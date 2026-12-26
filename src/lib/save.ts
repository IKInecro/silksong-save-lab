import type { JsonObject, SavedEntry, SceneEntry, SilksongSave } from '../types';

export const COLLECTION_NAMES = [
  'Tools',
  'ToolEquips',
  'Collectables',
  'Relics',
  'MateriumCollected',
  'QuestCompletionData',
  'MementosDeposited',
  'ReelbugsDeposited',
] as const;

export type CollectionName = (typeof COLLECTION_NAMES)[number];
export type SceneCollectionName = 'persistentBools' | 'persistentInts' | 'geoRocks';

export const SCENE_COLLECTION_NAMES: SceneCollectionName[] = [
  'persistentBools',
  'persistentInts',
  'geoRocks',
];

export function indexFirst<T>(entries: T[], key: (entry: T) => string): Map<string, T> {
  const result = new Map<string, T>();
  for (const entry of entries) {
    const id = key(entry);
    if (!result.has(id)) result.set(id, entry);
  }
  return result;
}

export const sceneKey = (scene: string, id: string) => JSON.stringify([scene, id]);

export function isRecord(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSavedEntry(entry: unknown): entry is SavedEntry {
  if (!isRecord(entry) || typeof entry.Name !== 'string') return false;
  if (entry.Data == null) return true;
  if (!isRecord(entry.Data)) return false;
  return Object.entries(entry.Data).every(([key, value]) => {
    if (key === 'Amount') return typeof value === 'number' && Number.isFinite(value);
    if (['IsUnlocked', 'IsCollected', 'HasSeenInRelicBoard', 'IsCompleted', 'IsDeposited'].includes(key)) {
      return typeof value === 'boolean';
    }
    return true;
  });
}

function optionalList(value: unknown, key: string, check: (entry: unknown) => boolean): boolean {
  if (value == null) return true;
  if (!isRecord(value)) return false;
  return (
    value[key] == null || (Array.isArray(value[key]) && value[key].every(check))
  );
}

function isSceneEntry(name: SceneCollectionName, entry: unknown): entry is SceneEntry {
  if (!isRecord(entry)) return false;
  if (typeof entry.SceneName !== 'string' || typeof entry.ID !== 'string') return false;
  if (name === 'persistentBools') return typeof entry.Value === 'boolean';
  return typeof entry.Value === 'number' && Number.isFinite(entry.Value);
}

/** Structural validation mirroring what the completion parsers rely on. */
export function isSilksongSave(value: unknown): value is SilksongSave {
  if (!isRecord(value) || !isRecord(value.playerData)) return false;
  const player = value.playerData;
  if (typeof player.silk !== 'number' || !Number.isFinite(player.silk)) return false;
  if (!COLLECTION_NAMES.every((name) => optionalList(player[name], 'savedData', isSavedEntry))) {
    return false;
  }
  if (
    !optionalList(
      player.EnemyJournalKillData,
      'list',
      (entry) =>
        isRecord(entry) &&
        typeof entry.Name === 'string' &&
        isRecord(entry.Record) &&
        typeof entry.Record.Kills === 'number' &&
        Number.isFinite(entry.Record.Kills),
    )
  ) {
    return false;
  }
  if (
    player.scenesVisited != null &&
    (!Array.isArray(player.scenesVisited) ||
      !player.scenesVisited.every((scene) => typeof scene === 'string'))
  ) {
    return false;
  }
  if (value.sceneData == null) return true;
  if (!isRecord(value.sceneData)) return false;
  const scene = value.sceneData;
  return SCENE_COLLECTION_NAMES.every((name) =>
    optionalList(scene[name], 'serializedList', (entry) => isSceneEntry(name, entry)),
  );
}

export interface ValidationIssue {
  level: 'error' | 'warning';
  key: string;
  params?: Record<string, string | number>;
}

/** Deep validation with human-readable (translatable) issues. */
export function validateSave(value: unknown): { ok: boolean; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  if (!isRecord(value)) {
    return { ok: false, issues: [{ level: 'error', key: 'val.notObject' }] };
  }
  if (!isRecord(value.playerData)) {
    return { ok: false, issues: [{ level: 'error', key: 'val.noPlayerData' }] };
  }
  if (typeof value.playerData.silk !== 'number' || !Number.isFinite(value.playerData.silk)) {
    issues.push({ level: 'error', key: 'val.noSilk' });
  }
  for (const name of COLLECTION_NAMES) {
    const list = value.playerData[name];
    if (list == null) continue;
    if (!isRecord(list) || (list.savedData != null && !Array.isArray(list.savedData))) {
      issues.push({ level: 'error', key: 'val.badCollection', params: { name } });
    } else if (Array.isArray(list.savedData) && !list.savedData.every(isSavedEntry)) {
      issues.push({ level: 'error', key: 'val.badCollectionEntry', params: { name } });
    }
  }
  const journal = value.playerData.EnemyJournalKillData;
  if (journal != null) {
    if (
      !isRecord(journal) ||
      (journal.list != null &&
        (!Array.isArray(journal.list) ||
          !journal.list.every(
            (e: unknown) =>
              isRecord(e) &&
              typeof e.Name === 'string' &&
              isRecord(e.Record) &&
              typeof e.Record.Kills === 'number',
          )))
    ) {
      issues.push({ level: 'error', key: 'val.badJournal' });
    }
  }
  if (
    value.playerData.scenesVisited != null &&
    (!Array.isArray(value.playerData.scenesVisited) ||
      !value.playerData.scenesVisited.every((s: unknown) => typeof s === 'string'))
  ) {
    issues.push({ level: 'error', key: 'val.badScenesVisited' });
  }
  if (value.sceneData != null) {
    if (!isRecord(value.sceneData)) {
      issues.push({ level: 'error', key: 'val.badSceneDataRoot' });
    } else {
      for (const name of SCENE_COLLECTION_NAMES) {
        const coll = value.sceneData[name];
        if (coll == null) continue;
        if (
          !isRecord(coll) ||
          (coll.serializedList != null &&
            (!Array.isArray(coll.serializedList) ||
              !coll.serializedList.every((e: unknown) => isSceneEntry(name, e))))
        ) {
          issues.push({ level: 'error', key: 'val.badSceneData', params: { name } });
        }
      }
    }
  }
  if (isSilksongSave(value)) {
    const p = value.playerData;
    const num = (key: string) => (typeof p[key] === 'number' && Number.isFinite(p[key]) ? p[key] : null);
    const geo = num('geo');
    const shards = num('ShellShards');
    const health = num('health');
    const maxHealth = num('maxHealth');
    const silk = num('silk');
    const silkMax = num('silkMax');
    const play = num('playTime');
    const completion = num('completionPercentage');
    if (geo != null && geo < 0) issues.push({ level: 'warning', key: 'val.negativeGeo', params: { value: geo } });
    if (shards != null && shards < 0) issues.push({ level: 'warning', key: 'val.negativeShards', params: { value: shards } });
    if (health != null && maxHealth != null && health > maxHealth) {
      issues.push({ level: 'warning', key: 'val.healthAboveMax', params: { health, maxHealth } });
    }
    if (health != null && health <= 0) issues.push({ level: 'warning', key: 'val.healthNonPositive', params: { value: health } });
    if (silk != null && silkMax != null && (silk < 0 || silk > silkMax)) {
      issues.push({ level: 'warning', key: 'val.silkRange', params: { silk, silkMax } });
    }
    if (play != null && play < 0) issues.push({ level: 'warning', key: 'val.negativePlaytime' });
    if (completion != null && (completion < 0 || completion > 107)) {
      issues.push({ level: 'warning', key: 'val.completionAbnormal', params: { value: completion } });
    }
    if (typeof p.respawnScene !== 'string' || !p.respawnScene) {
      issues.push({ level: 'warning', key: 'val.noRespawnScene' });
    }
    if (typeof p.respawnMarkerName !== 'string' || !p.respawnMarkerName) {
      issues.push({ level: 'warning', key: 'val.noRespawnMarker' });
    }
    const zone = num('mapZone');
    if (zone == null) issues.push({ level: 'warning', key: 'val.noMapZone' });
  }
  return { ok: !issues.some((i) => i.level === 'error'), issues };
}

/* ---------- Stats ---------- */

export interface UnlockedTool {
  name: string;
  amount: number;
}

export interface SaveStats {
  playSeconds: number;
  geo: number;
  shellShards: number;
  health: number;
  maxHealth: number;
  silk: number;
  silkMax: number;
  spoolParts: number;
  act: 1 | 2 | 3;
  permadeathMode: number;
  respawnScene: string;
  respawnMarkerName: string;
  atBench: boolean;
  mapZone: number | null;
  currentArea: string;
  heroCorpseScene: string;
  heroCorpseGeo: number | null;
  scenesVisitedCount: number;
  scenesMappedCount: number;
  heartPieces: number;
  nailUpgrades: number;
  gameCompletion: number | null;
  version: string;
  saveDate: string;
  revision: number | null;
  tools: UnlockedTool[];
  crests: { name: string; unlocked: boolean }[];
  abilities: { key: string; unlocked: boolean }[];
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export const ABILITY_FLAGS = [
  'hasBrolly',
  'hasDoubleJump',
  'hasDash',
  'hasWalljump',
  'hasNeedolin',
  'hasHarpoonDash',
  'HasBoundCrestUpgrader',
  'hasSuperJump',
] as const;

export function getCollection(player: JsonObject, name: CollectionName): SavedEntry[] {
  const list = player[name]?.savedData;
  return Array.isArray(list) ? (list as SavedEntry[]) : [];
}

export function computeStats(save: SilksongSave): SaveStats {
  const p = save.playerData;
  const visited = Array.isArray(p.scenesVisited) ? p.scenesVisited : [];
  const mapped = Array.isArray(p.scenesMapped) ? p.scenesMapped : [];
  const tools: UnlockedTool[] = getCollection(p, 'Tools')
    .filter((e) => e.Data?.IsUnlocked)
    .map((e) => ({ name: e.Name, amount: num(e.Data?.Amount) ?? 0 }));
  const crests = getCollection(p, 'ToolEquips')
    .filter((e) => e.Data && 'IsUnlocked' in e.Data)
    .map((e) => ({ name: e.Name, unlocked: !!e.Data?.IsUnlocked }));
  let act: 1 | 2 | 3 = 1;
  if (p.act3_wokeUp) act = 3;
  else if (p.act2Started) act = 2;
  return {
    playSeconds: num(p.playTime) ?? 0,
    geo: num(p.geo) ?? 0,
    shellShards: num(p.ShellShards) ?? 0,
    health: num(p.health) ?? 0,
    maxHealth: num(p.maxHealth) ?? 0,
    silk: num(p.silk) ?? 0,
    silkMax: num(p.silkMax) ?? 0,
    spoolParts: num(p.silkSpoolParts) ?? 0,
    act,
    permadeathMode: num(p.permadeathMode) ?? 0,
    respawnScene: typeof p.respawnScene === 'string' ? p.respawnScene : '',
    respawnMarkerName: typeof p.respawnMarkerName === 'string' ? p.respawnMarkerName : '',
    atBench: !!p.atBench,
    mapZone: num(p.mapZone),
    currentArea: typeof p.currentArea === 'string' ? p.currentArea : '',
    heroCorpseScene: typeof p.HeroCorpseScene === 'string' ? p.HeroCorpseScene : '',
    heroCorpseGeo: num(p.HeroCorpseMoneyPool),
    scenesVisitedCount: visited.length,
    scenesMappedCount: mapped.length,
    heartPieces: num(p.heartPieces) ?? 0,
    nailUpgrades: num(p.nailUpgrades) ?? 0,
    gameCompletion: num(p.completionPercentage),
    version: typeof p.version === 'string' ? p.version : '',
    saveDate: typeof p.date === 'string' ? p.date : '',
    revision: num(p.RevisionBreak),
    tools,
    crests,
    abilities: ABILITY_FLAGS.map((key) => ({ key, unlocked: !!p[key] })),
  };
}
