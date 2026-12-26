import { afterEach, describe, expect, it } from 'vitest';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeSaveText } from '../src/lib/codec';
import {
  createSyncer,
  isEditedSaveName,
  parseArgs,
  validateSaveBytes,
} from '../scripts/save-sync.mjs';

function makeSave(overrides = {}) {
  return encodeSaveText(
    JSON.stringify({
      playerData: {
        silk: 5,
        silkMax: 9,
        health: 5,
        maxHealth: 5,
        geo: 100,
        ShellShards: 10,
        playTime: 3600,
        respawnScene: 'Peak_02',
        respawnMarkerName: 'RestBench',
        mapZone: 24,
        atBench: true,
        completionPercentage: 42.5,
        ...overrides,
      },
      sceneData: { persistentBools: { serializedList: [] } },
    }),
  );
}

const dirs = [];

function setup({ initialSave = makeSave(), gameRunning = false, realQuietMs = 0, now } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'silksong-sync-test-'));
  dirs.push(root);
  const paths = {
    saveDir: join(root, 'save'),
    syncDir: join(root, 'sync'),
    downloadsDir: join(root, 'downloads'),
    backupRoot: join(root, 'backups'),
    archiveDir: join(root, 'archive'),
    logFile: join(root, 'sync.log'),
  };
  mkdirSync(paths.saveDir, { recursive: true });
  mkdirSync(paths.downloadsDir, { recursive: true });
  const primary = join(paths.saveDir, 'user1.dat');
  const mirror = join(paths.saveDir, 'user1_1.0.30000.dat');
  writeFileSync(primary, initialSave);
  chmodSync(primary, 0o640);
  writeFileSync(mirror, initialSave);
  chmodSync(mirror, 0o644);

  const ctx = {
    root,
    paths,
    primary,
    mirror,
    syncCopy: join(paths.syncDir, 'user1.dat'),
    gameRunning,
    logs: [],
    notifications: [],
  };
  ctx.syncer = createSyncer({
    ...paths,
    gameRunning,
    realQuietMs,
    now,
    onLog: (line) => ctx.logs.push(line),
    notify: (title, body, urgency) => ctx.notifications.push({ title, body, urgency }),
    isGameRunning: () => ctx.gameRunning,
  });
  return ctx;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('save-sync validation and helpers', () => {
  it('validates Silksong saves and rejects corrupted files', () => {
    const bytes = makeSave();
    const info = validateSaveBytes(bytes);
    expect(info.data.playerData.respawnScene).toBe('Peak_02');

    const badHeader = Buffer.from(bytes);
    badHeader[0] = 9;
    expect(() => validateSaveBytes(badHeader)).toThrowError(/Header/);

    const truncated = bytes.subarray(0, bytes.length - 5);
    expect(() => validateSaveBytes(truncated)).toThrowError(/payload|Panjang/);

    const notSave = encodeSaveText(JSON.stringify({ hello: 'world' }));
    expect(() => validateSaveBytes(notSave)).toThrowError(/playerData/);
  });

  it('recognizes Save Lab download names including browser dedupe suffixes', () => {
    expect(isEditedSaveName('user1.edited.dat')).toBe(true);
    expect(isEditedSaveName('user1.edited (1).dat')).toBe(true);
    expect(isEditedSaveName('user1 (1).edited.dat')).toBe(true);
    expect(isEditedSaveName('user1.EDITED.DAT')).toBe(true);
    expect(isEditedSaveName('user1.backup.dat')).toBe(false);
    expect(isEditedSaveName('user1.dat')).toBe(false);
    expect(isEditedSaveName('user1.edited.dat.crdownload')).toBe(false);
    expect(isEditedSaveName('.user1.edited.dat')).toBe(false);
  });

  it('parses CLI options', () => {
    expect(parseArgs(['--check'])).toEqual({ _: [], check: true });
    expect(parseArgs(['--apply', '/tmp/a.edited.dat']).apply).toBe('/tmp/a.edited.dat');
    expect(parseArgs(['--save-dir', '/x', '--interval', '500'])).toMatchObject({
      saveDir: '/x',
      interval: '500',
    });
    expect(() => parseArgs(['--nope'])).toThrowError();
    expect(() => parseArgs(['--apply'])).toThrowError();
  });
});

describe('save-sync folder daemon', () => {
  it('mirrors the real save and auto-applies a newly downloaded .edited.dat', () => {
    const saveA = makeSave();
    const saveB = makeSave({ geo: 777, respawnScene: 'Bone_01c', playTime: 7200 });
    const ctx = setup({ initialSave: saveA });

    ctx.syncer.tick();
    expect(readFileSync(ctx.syncCopy).equals(saveA)).toBe(true);
    expect(readdirSync(ctx.paths.backupRoot)).toHaveLength(0);

    const downloaded = join(ctx.paths.downloadsDir, 'user1.edited.dat');
    writeFileSync(downloaded, saveB);
    ctx.syncer.tick();

    expect(readFileSync(ctx.primary).equals(saveB)).toBe(true);
    expect(readFileSync(ctx.mirror).equals(saveB)).toBe(true);
    expect(readFileSync(ctx.syncCopy).equals(saveB)).toBe(true);
    expect(statSync(ctx.primary).mode & 0o777).toBe(0o640);
    expect(existsSync(downloaded)).toBe(false);
    expect(readdirSync(ctx.paths.archiveDir)).toHaveLength(1);

    const backups = readdirSync(ctx.paths.backupRoot);
    expect(backups).toHaveLength(1);
    const backupDir = join(ctx.paths.backupRoot, backups[0]);
    expect(readFileSync(join(backupDir, 'user1.dat')).equals(saveA)).toBe(true);
    expect(readFileSync(join(backupDir, 'user1_1.0.30000.dat')).equals(saveA)).toBe(true);
    const meta = JSON.parse(readFileSync(join(backupDir, 'metadata.json'), 'utf8'));
    expect(meta.reason).toBe('apply-edited-download');
    expect(meta.sourceFile).toBe('user1.edited.dat');
    expect(ctx.notifications.some((n) => n.title === 'Save Silksong diperbarui')).toBe(true);

    // Idle ticks don't create extra backups or touch the save.
    ctx.syncer.tick();
    ctx.syncer.tick();
    expect(readdirSync(ctx.paths.backupRoot)).toHaveLength(1);
    expect(readFileSync(ctx.primary).equals(saveB)).toBe(true);
  });

  it('leaves pre-existing edited downloads alone at startup', () => {
    const saveA = makeSave();
    const saveOld = makeSave({ geo: 1 });
    const saveNew = makeSave({ geo: 2 });
    const ctx = setup({ initialSave: saveA });
    writeFileSync(join(ctx.paths.downloadsDir, 'user1.edited.dat'), saveOld);

    const syncer = createSyncer({
      ...ctx.paths,
      onLog: (line) => ctx.logs.push(line),
      notify: (title, body) => ctx.notifications.push({ title, body }),
      isGameRunning: () => false,
    });
    ctx.syncer = syncer;
    syncer.tick();
    expect(readFileSync(ctx.primary).equals(saveA)).toBe(true);
    expect(existsSync(join(ctx.paths.downloadsDir, 'user1.edited.dat'))).toBe(true);
    expect(ctx.logs.some((l) => l.includes('Mengabaikan 1 file'))).toBe(true);
    expect(ctx.notifications.some((n) => n.title === 'File .edited.dat lama ditemukan')).toBe(true);
    expect(readdirSync(ctx.paths.backupRoot)).toHaveLength(0);

    // A genuinely new download (dedupe-style name) is still applied.
    writeFileSync(join(ctx.paths.downloadsDir, 'user1.edited (1).dat'), saveNew);
    syncer.tick();
    expect(readFileSync(ctx.primary).equals(saveNew)).toBe(true);
    expect(existsSync(join(ctx.paths.downloadsDir, 'user1.edited.dat'))).toBe(true);
    expect(existsSync(join(ctx.paths.downloadsDir, 'user1.edited (1).dat'))).toBe(false);
    expect(readdirSync(ctx.paths.backupRoot)).toHaveLength(1);
  });

  it('queues an edit while the game is running and applies it after the game exits', () => {
    const saveA = makeSave();
    const saveB = makeSave({ geo: 999 });
    const ctx = setup({ initialSave: saveA, gameRunning: true });
    const downloaded = join(ctx.paths.downloadsDir, 'user1.edited.dat');
    writeFileSync(downloaded, saveB);

    ctx.syncer.tick();
    ctx.syncer.tick();
    expect(readFileSync(ctx.primary).equals(saveA)).toBe(true);
    expect(existsSync(downloaded)).toBe(true);
    expect(ctx.notifications.filter((n) => n.title === 'Edit save menunggu')).toHaveLength(1);
    expect(ctx.logs.filter((l) => l.includes('Silksong masih berjalan'))).toHaveLength(1);
    expect(readdirSync(ctx.paths.backupRoot)).toHaveLength(0);

    ctx.gameRunning = false;
    ctx.syncer.tick();
    expect(readFileSync(ctx.primary).equals(saveB)).toBe(true);
    expect(readFileSync(ctx.mirror).equals(saveB)).toBe(true);
    expect(readFileSync(ctx.syncCopy).equals(saveB)).toBe(true);
    expect(existsSync(downloaded)).toBe(false);
    expect(readdirSync(ctx.paths.backupRoot)).toHaveLength(1);
  });

  it('waits for the real save to settle, then applies and backs up the latest game save', () => {
    let clock = 1_000_000;
    const saveA = makeSave();
    const saveD = makeSave({ geo: 444, respawnScene: 'Peak_12' });
    const saveB = makeSave({ geo: 555 });
    const ctx = setup({ initialSave: saveA, realQuietMs: 5000, now: () => clock });
    ctx.syncer.tick();

    // Game writes a newer save then exits.
    writeFileSync(ctx.primary, saveD);
    const old = new Date(Date.now() - 5000);
    utimesSync(ctx.primary, old, old);
    ctx.syncer.tick();
    expect(readFileSync(ctx.syncCopy).equals(saveD)).toBe(true);

    writeFileSync(join(ctx.paths.downloadsDir, 'user1.edited.dat'), saveB);
    clock += 1000;
    ctx.syncer.tick();
    expect(readFileSync(ctx.primary).equals(saveD)).toBe(true);
    expect(readdirSync(ctx.paths.backupRoot)).toHaveLength(0);

    clock += 5000;
    ctx.syncer.tick();
    expect(readFileSync(ctx.primary).equals(saveB)).toBe(true);
    const backupDir = join(ctx.paths.backupRoot, readdirSync(ctx.paths.backupRoot)[0]);
    expect(readFileSync(join(backupDir, 'user1.dat')).equals(saveD)).toBe(true);
  });

  it('applies only the newest edit when multiple downloads are queued', () => {
    const saveA = makeSave();
    const older = makeSave({ geo: 10 });
    const newer = makeSave({ geo: 20 });
    const ctx = setup({ initialSave: saveA, gameRunning: true });
    const oldPath = join(ctx.paths.downloadsDir, 'user1.edited.dat');
    const newPath = join(ctx.paths.downloadsDir, 'user1.edited (1).dat');
    writeFileSync(oldPath, older);
    writeFileSync(newPath, newer);
    const past = new Date(Date.now() - 10_000);
    utimesSync(oldPath, past, past);

    ctx.syncer.tick();
    expect(readFileSync(ctx.primary).equals(saveA)).toBe(true);
    ctx.gameRunning = false;
    ctx.syncer.tick();

    expect(readFileSync(ctx.primary).equals(newer)).toBe(true);
    expect(existsSync(oldPath)).toBe(false);
    expect(existsSync(newPath)).toBe(false);
    expect(readdirSync(ctx.paths.archiveDir)).toHaveLength(2);
    expect(readdirSync(ctx.paths.backupRoot)).toHaveLength(1);
  });

  it('ignores persistently invalid edited files without deleting them', () => {
    let clock = 1_000_000;
    const saveA = makeSave();
    const ctx = setup({ initialSave: saveA, now: () => clock });
    const badPath = join(ctx.paths.downloadsDir, 'user1.edited.dat');
    writeFileSync(badPath, Buffer.from('definitely not a save'));

    ctx.syncer.tick();
    expect(existsSync(badPath)).toBe(true);
    expect(ctx.notifications.some((n) => n.title === 'File .edited.dat tidak valid')).toBe(false);

    clock += 10_000;
    ctx.syncer.tick();
    ctx.syncer.tick();
    expect(existsSync(badPath)).toBe(true);
    expect(readFileSync(ctx.primary).equals(saveA)).toBe(true);
    expect(ctx.notifications.filter((n) => n.title === 'File .edited.dat tidak valid')).toHaveLength(1);
    expect(readdirSync(ctx.paths.backupRoot)).toHaveLength(0);
  });

  it('manualApply refuses while the game runs, then works when closed', () => {
    const saveA = makeSave();
    const saveB = makeSave({ geo: 88 });
    const ctx = setup({ initialSave: saveA, gameRunning: true });
    const file = join(ctx.root, 'manual.edited.dat');
    writeFileSync(file, saveB);

    expect(() => ctx.syncer.manualApply(file)).toThrowError(/Silksong masih berjalan/);
    expect(readFileSync(ctx.primary).equals(saveA)).toBe(true);

    ctx.gameRunning = false;
    const result = ctx.syncer.manualApply(file);
    expect(result.applied).toBe(true);
    expect(readFileSync(ctx.primary).equals(saveB)).toBe(true);
    expect(readFileSync(ctx.mirror).equals(saveB)).toBe(true);
    expect(readFileSync(ctx.syncCopy).equals(saveB)).toBe(true);
    expect(readdirSync(ctx.paths.backupRoot)).toHaveLength(1);
    // External file outside watched folders is left alone.
    expect(existsSync(file)).toBe(true);
  });
});
