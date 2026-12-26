import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  SAVE_HEADER,
  SaveCodecError,
  decodeSaveText,
  encodeSaveObject,
  encodeSaveText,
  extractPayload,
} from '../src/lib/codec';
import { computeStats, isSilksongSave, validateSave } from '../src/lib/save';
import { evaluateCompletion } from '../src/lib/completion';
import { COMPLETION_DATA, ALL_BENCHES, MAP_DATA, findBenchForSave } from '../src/data';
import type { SilksongSave } from '../src/types';

function minimalSave(overrides: Record<string, unknown> = {}): SilksongSave {
  return {
    playerData: {
      silk: 5,
      silkMax: 9,
      health: 5,
      maxHealth: 5,
      geo: 100,
      ShellShards: 10,
      playTime: 3600,
      respawnScene: 'Bone_01c',
      respawnMarkerName: 'RestBench',
      mapZone: 2,
      atBench: true,
      act2Started: false,
      act3_wokeUp: false,
      permadeathMode: 0,
      scenesVisited: ['Tut_01', 'Bone_01c'],
      ...overrides,
    },
    sceneData: {
      persistentBools: { serializedList: [{ SceneName: 'Bone_01c', ID: 'Flag', Value: true }] },
      persistentInts: { serializedList: [] },
      geoRocks: { serializedList: [] },
    },
  };
}

describe('save codec', () => {
  it('round-trips a synthetic save byte-for-byte', () => {
    const text = JSON.stringify(minimalSave());
    const encoded = encodeSaveText(text);
    expect(encoded.subarray(0, 22)).toEqual(SAVE_HEADER);
    expect(encoded[encoded.length - 1]).toBe(0x0b);
    expect(decodeSaveText(encoded)).toBe(text);
    // Deterministic encryption: encoding the same text twice yields identical bytes.
    expect(encodeSaveText(text)).toEqual(encoded);
  });

  it('encodes a JSON object with the same result as its compact text', () => {
    const save = minimalSave();
    expect(encodeSaveObject(save)).toEqual(encodeSaveText(JSON.stringify(save)));
  });

  it('rejects files with an unknown header', () => {
    const bytes = encodeSaveText(JSON.stringify(minimalSave()));
    bytes[0] = 9;
    expect(() => decodeSaveText(bytes)).toThrowError(SaveCodecError);
    try {
      decodeSaveText(bytes);
    } catch (err) {
      expect((err as SaveCodecError).code).toBe('bad-header');
    }
  });

  it('rejects truncated files and empty buffers', () => {
    const bytes = encodeSaveText(JSON.stringify(minimalSave()));
    expect(() => extractPayload(bytes.subarray(0, bytes.length - 5))).toThrowError(SaveCodecError);
    expect(() => decodeSaveText(new Uint8Array([1, 2, 3]))).toThrowError(SaveCodecError);
  });

  it('rejects corrupted ciphertext', () => {
    const bytes = encodeSaveText(JSON.stringify(minimalSave()));
    // Payload starts after header + varint; flip one base64 char in the middle.
    const payload = extractPayload(bytes);
    const copy = new Uint8Array(bytes);
    const start = copy.length - 1 - payload.length;
    const mid = start + Math.floor(payload.length / 2);
    copy[mid] = copy[mid] === 0x41 ? 0x42 : 0x41;
    expect(() => decodeSaveText(copy)).toThrowError(SaveCodecError);
  });

  it('decodes the bundled demo save and re-encodes identically', () => {
    const demoPath = resolve('public/demo/demo-save.dat');
    if (!existsSync(demoPath)) return; // fixture is optional in fresh checkouts
    const raw = readFileSync(demoPath);
    const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    const text = decodeSaveText(bytes);
    const save = JSON.parse(text) as SilksongSave;
    expect(isSilksongSave(save)).toBe(true);
    expect(validateSave(save).ok).toBe(true);
    expect(encodeSaveText(text)).toEqual(bytes);
    const stats = computeStats(save);
    expect(stats.act).toBeGreaterThanOrEqual(1);
  });
});

describe('save validation & stats', () => {
  it('accepts a valid minimal save', () => {
    expect(isSilksongSave(minimalSave())).toBe(true);
    expect(validateSave(minimalSave()).ok).toBe(true);
  });

  it('rejects saves without playerData or silk', () => {
    expect(isSilksongSave({ playerData: {} })).toBe(false);
    expect(validateSave({}).ok).toBe(false);
    expect(validateSave({ playerData: { silk: 1, scenesVisited: 'Tut_01' } }).ok).toBe(false);
  });

  it('warns about suspicious values without blocking export', () => {
    const save = minimalSave({ geo: -5, health: 9, maxHealth: 5, completionPercentage: 137 });
    const result = validateSave(save);
    expect(result.ok).toBe(true);
    const keys = result.issues.map((i) => i.key);
    expect(keys).toContain('val.negativeGeo');
    expect(keys).toContain('val.healthAboveMax');
    expect(keys).toContain('val.completionAbnormal');
  });

  it('derives act and basic stats', () => {
    expect(computeStats(minimalSave()).act).toBe(1);
    expect(computeStats(minimalSave({ act2Started: true })).act).toBe(2);
    expect(computeStats(minimalSave({ act2Started: true, act3_wokeUp: true })).act).toBe(3);
    const stats = computeStats(minimalSave({ geo: 123, ShellShards: 45 }));
    expect(stats.geo).toBe(123);
    expect(stats.shellShards).toBe(45);
    expect(stats.scenesVisitedCount).toBe(2);
  });
});

describe('completion model', () => {
  it('sums to the 107% maximum across all categories', () => {
    const total = COMPLETION_DATA.categories.reduce((sum, c) => sum + c.percent, 0);
    expect(Math.round(total * 100) / 100).toBe(107);
    const result = evaluateCompletion(minimalSave(), COMPLETION_DATA);
    expect(result.totalPercent).toBe(107);
    expect(result.score).toBe(0);
    expect(result.totalScored).toBeGreaterThan(0);
  });

  it('evaluates flags, tools, scenes and journal entries', () => {
    const save = minimalSave({
      nailUpgrades: 2,
      hasDash: true,
      hasBrolly: true,
      Tools: {
        savedData: [{ Name: 'Straight Pin', Data: { IsUnlocked: true } }],
      },
      ToolEquips: { savedData: [{ Name: 'Hunter', Data: { IsUnlocked: true } }] },
      EnemyJournalKillData: { list: [{ Name: 'Crawlid', Record: { Kills: 3 } }] },
    });
    const result = evaluateCompletion(save, COMPLETION_DATA);
    const tools = result.byId['tools'];
    expect(tools.score).toBeGreaterThanOrEqual(1);
    expect(tools.items.find((i) => i.name === 'Straight Pin')?.unlocked).toBe(true);
    const upgrades = result.byId['upgrades'];
    expect(upgrades.items.find((i) => i.name === 'Sharpened Needle')?.unlocked).toBe(true);
    expect(upgrades.items.find((i) => i.name === 'Shining Needle')?.unlocked).toBe(true);
    expect(upgrades.items.find((i) => i.name === 'Hivesteel Needle')?.unlocked).toBe(false);
    expect(result.score).toBeGreaterThan(0);
    // Journal-linked locations are exposed for the map overlay.
    const journalItems = [...result.byLocation.values()].flatMap((l) => l.items);
    expect(journalItems.some((i) => i.categoryId === 'hunter-s-journal')).toBe(true);
  });

  it('marks map locations finished when a linked item is unlocked', () => {
    const save = minimalSave({ hasDash: true });
    const result = evaluateCompletion(save, COMPLETION_DATA);
    expect(result.byLocation.size).toBeGreaterThan(100);
    const finished = [...result.byLocation.values()].filter((l) => l.unlocked);
    expect(finished.length).toBeGreaterThan(0);
  });
});

describe('static datasets', () => {
  it('bench picker data is complete and searchable', () => {
    expect(ALL_BENCHES.length).toBeGreaterThan(120);
    const peak = findBenchForSave('Peak_12', 'RestBench (1)', 24);
    expect(peak?.regionName).toBe('Mount Fay');
    expect(peak?.kind).toBe('bench');
    expect(['bench', 'tollbench', 'bellbench', 'spawn']).toContain(peak?.kind);
  });

  it('map dataset covers every MapGenie category and region', () => {
    expect(MAP_DATA.markers.length).toBe(2253);
    expect(MAP_DATA.categories.length).toBe(50);
    expect(MAP_DATA.regions.length).toBe(40);
    const catIds = new Set(MAP_DATA.categories.map((c) => c.id));
    for (const m of MAP_DATA.markers) expect(catIds.has(m.cat)).toBe(true);
    const bench = MAP_DATA.categories.find((c) => c.title === 'Bench');
    expect(bench?.count).toBe(101);
  });
});
