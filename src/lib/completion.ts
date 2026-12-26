import {
  COLLECTION_NAMES,
  getCollection,
  indexFirst,
  isRecord,
  sceneKey,
  type CollectionName,
} from './save';
import type {
  CompletionCategoryRaw,
  CompletionData,
  CompletionItemRaw,
  Parsing,
  ParsingInfo,
  SilksongSave,
} from '../types';

type SavedEntry = { Name: string; Data?: Record<string, any> | null };
type JournalEntry = { Name: string; Record: { Kills: number } };
type SceneEntryLike = { SceneName: string; ID: string; Value: number | boolean };

export type ProgressMap = Record<CollectionName, Map<string, SavedEntry>>;

export interface SaveIndex {
  player: Record<string, any>;
  collections: ProgressMap;
  journal: Map<string, JournalEntry>;
  visited: Set<string>;
  mementos: Set<string>;
  reelbugs: Set<string>;
  scenes: Record<'persistentBools' | 'persistentInts' | 'geoRocks', Map<string, SceneEntryLike>>;
}

/** Build the lookup tables the save-progress parsers need (first entry wins, like the game). */
export function buildSaveIndex(save: SilksongSave): SaveIndex {
  const player = save.playerData ?? {};
  const emptyCollections = {} as ProgressMap;
  for (const name of COLLECTION_NAMES) {
    emptyCollections[name] = new Map();
  }
  for (const name of COLLECTION_NAMES) {
    if (name === 'MementosDeposited' || name === 'ReelbugsDeposited') continue;
    const entries = getCollection(player, name);
    emptyCollections[name] = indexFirst(entries, (e) => e.Name);
  }
  const journal = indexFirst(
    Array.isArray(player.EnemyJournalKillData?.list)
      ? (player.EnemyJournalKillData.list as JournalEntry[])
      : [],
    (e) => e.Name,
  );
  const visited = new Set<string>(
    Array.isArray(player.scenesVisited) ? (player.scenesVisited as string[]) : [],
  );
  const deposits = (entries: SavedEntry[] | undefined) =>
    new Set((entries ?? []).filter((entry) => entry.Data?.IsDeposited).map((entry) => entry.Name));
  const scenes = {
    persistentBools: indexFirst<SceneEntryLike>(
      save.sceneData?.persistentBools?.serializedList ?? [],
      (e) => sceneKey(e.SceneName, e.ID),
    ),
    persistentInts: indexFirst<SceneEntryLike>(
      save.sceneData?.persistentInts?.serializedList ?? [],
      (e) => sceneKey(e.SceneName, e.ID),
    ),
    geoRocks: indexFirst<SceneEntryLike>(
      save.sceneData?.geoRocks?.serializedList ?? [],
      (e) => sceneKey(e.SceneName, e.ID),
    ),
  };
  return {
    player,
    collections: emptyCollections,
    journal,
    visited,
    mementos: deposits(player.MementosDeposited?.savedData),
    reelbugs: deposits(player.ReelbugsDeposited?.savedData),
    scenes,
  };
}

type ParseOutcome = { unlocked: boolean; returnValue?: unknown };

/**
 * Evaluate one parsing rule (or list of alternatives) against the save.
 * Ported from Br3zzly/silksong-completionist (MIT).
 */
export function createParser(index: SaveIndex) {
  const { player, collections, journal, visited, mementos, reelbugs, scenes } = index;
  const data = (collection: CollectionName, name: string) => collections[collection]?.get(name)?.Data;
  const hasCollectable = (name: string) => {
    const amount = data('Collectables', name)?.Amount;
    return typeof amount === 'number' && amount > 0;
  };
  const sceneValue = (
    collection: 'persistentBools' | 'persistentInts' | 'geoRocks',
    pair: [string, string],
  ) => scenes[collection]?.get(sceneKey(pair[0], pair[1]))?.Value;

  function parse(info: Parsing | ParsingInfo | null | undefined): ParseOutcome {
    if (info == null) return { unlocked: false };
    if (Array.isArray(info)) {
      for (const alt of info) {
        const result = parse(alt);
        if (result.unlocked) return result;
      }
      return { unlocked: false };
    }
    const id = info.internalId;
    switch (info.type) {
      case 'flag':
        return { unlocked: !!player[id] };
      case 'flagAnyOf':
        return { unlocked: (id as string[]).some((name) => !!player[name]) };
      case 'flagAllOf':
        return { unlocked: (id as string[]).every((name) => !!player[name]) };
      case 'flagMin': {
        const value = player[id[0]] ?? 0;
        return { unlocked: typeof value === 'number' && value >= id[1] };
      }
      case 'flagReturn':
        return { unlocked: !!player[id], returnValue: player[id] };
      case 'tool':
        return { unlocked: (id as string[]).some((name) => !!data('Tools', name)?.IsUnlocked) };
      case 'journal': {
        const entry = journal.get(id);
        return { unlocked: !!entry && entry.Record.Kills >= 0, returnValue: entry?.Record.Kills ?? 0 };
      }
      case 'journalKill':
        return { unlocked: (journal.get(id)?.Record.Kills ?? 0) > 0 };
      case 'crest':
        return { unlocked: !!data('ToolEquips', id)?.IsUnlocked };
      case 'collectable':
        return { unlocked: hasCollectable(id) };
      case 'reelbug':
        // Turning a catch in to Scratch removes it from the net.
        return { unlocked: reelbugs.has(id) || hasCollectable(id) };
      case 'relic':
        return { unlocked: !!data('Relics', id)?.IsCollected };
      case 'materium': {
        if (!player.ConstructedMaterium) return { unlocked: false };
        const entry = data('MateriumCollected', id);
        return {
          unlocked: !!(
            entry?.IsCollected ||
            entry?.HasSeenInRelicBoard ||
            (info.unlockedBy && parse(info.unlockedBy).unlocked)
          ),
        };
      }
      case 'quill':
        return { unlocked: !!player[id], returnValue: player[id] ? player.QuillState : 0 };
      case 'quest':
        return { unlocked: !!data('QuestCompletionData', id)?.IsCompleted };
      case 'sceneDataBool':
        return { unlocked: !!sceneValue('persistentBools', id) };
      case 'sceneDataInt':
        return { unlocked: sceneValue('persistentInts', id) === id[2] };
      case 'sceneDataIntRosaries':
        return { unlocked: sceneValue('persistentInts', id) === -1 };
      case 'sceneDataIntShards':
        return { unlocked: !sceneValue('persistentInts', id) };
      case 'sceneDataGeo':
        return { unlocked: !sceneValue('geoRocks', id) };
      case 'sceneVisited':
        return { unlocked: visited.has(id) };
      case 'mementoDeposit':
        return { unlocked: mementos.has(id) };
      default:
        return { unlocked: false };
    }
  }
  return parse;
}

export interface CompletionItemResult {
  key: string;
  index: number;
  name: string;
  section: string;
  act: number;
  percent: number;
  unlocked: boolean;
  loc?: number;
  excluded: boolean;
}

export interface CompletionSectionResult {
  name: string;
  items: CompletionItemResult[];
}

export interface CompletionCategoryResult {
  id: string;
  name: string;
  description: string;
  maxPercent: number;
  score: number;
  done: number;
  total: number;
  scored: number;
  sections: CompletionSectionResult[];
  items: CompletionItemResult[];
}

export interface LocationProgress {
  unlocked: boolean;
  items: {
    key: string;
    name: string;
    categoryId: string;
    categoryName: string;
    percent: number;
    unlocked: boolean;
  }[];
}

export interface CompletionResult {
  mode: 'classic' | 'steelSoul';
  score: number;
  totalPercent: number;
  rating: number;
  categories: CompletionCategoryResult[];
  byId: Record<string, CompletionCategoryResult>;
  byLocation: Map<number, LocationProgress>;
  unlockedScored: number;
  totalScored: number;
}

function isExcluded(item: CompletionItemRaw, mode: 'classic' | 'steelSoul'): boolean {
  if (item.classicOnly && mode !== 'classic') return true;
  if (item.steelOnly && mode !== 'steelSoul') return true;
  return false;
}

export function evaluateCompletion(save: SilksongSave, data: CompletionData): CompletionResult {
  const mode: 'classic' | 'steelSoul' = (save.playerData?.permadeathMode ?? 0) === 0 ? 'classic' : 'steelSoul';
  const parse = createParser(buildSaveIndex(save));
  const categories: CompletionCategoryResult[] = [];
  const byId: Record<string, CompletionCategoryResult> = {};
  const byLocation = new Map<number, LocationProgress>();
  let score = 0;
  let totalPercent = 0;
  let unlockedScored = 0;
  let totalScored = 0;

  for (const cat of data.categories as CompletionCategoryRaw[]) {
    const items: CompletionItemResult[] = [];
    let catScore = 0;
    let catMax = 0;
    let done = 0;
    let scored = 0;
    cat.items.forEach((item, index) => {
      const excluded = isExcluded(item, mode);
      const unlocked = excluded ? false : !!parse(item.parsing).unlocked;
      const percent = item.percent || 0;
      if (!excluded && percent > 0) {
        catMax += percent;
        totalScored += 1;
        if (unlocked) {
          catScore += percent;
          unlockedScored += 1;
        }
      }
      if (unlocked) done += 1;
      if (percent > 0 && !excluded) scored += 1;
      const result: CompletionItemResult = {
        key: `${cat.id}:${index}`,
        index,
        name: item.name,
        section: item.section || 'default',
        act: item.act || 0,
        percent,
        unlocked,
        loc: item.loc,
        excluded,
      };
      items.push(result);
      if (typeof item.loc === 'number' && item.loc > 0 && !excluded) {
        const entry = byLocation.get(item.loc) ?? { unlocked: false, items: [] };
        entry.items.push({
          key: result.key,
          name: item.name,
          categoryId: cat.id,
          categoryName: cat.name,
          percent,
          unlocked,
        });
        if (unlocked) entry.unlocked = true;
        byLocation.set(item.loc, entry);
      }
    });
    const sections: CompletionSectionResult[] = [];
    for (const item of items) {
      let section = sections.find((s) => s.name === item.section);
      if (!section) {
        section = { name: item.section, items: [] };
        sections.push(section);
      }
      section.items.push(item);
    }
    const result: CompletionCategoryResult = {
      id: cat.id,
      name: cat.name,
      description: cat.description,
      maxPercent: Math.round(catMax * 1000) / 1000,
      score: Math.round(catScore * 1000) / 1000,
      done,
      total: items.filter((i) => !i.excluded).length,
      scored,
      sections,
      items,
    };
    categories.push(result);
    byId[cat.id] = result;
    score += catScore;
    totalPercent += catMax;
  }

  score = Math.round(score * 1000) / 1000;
  totalPercent = Math.round(totalPercent * 1000) / 1000;
  return {
    mode,
    score,
    totalPercent,
    rating: totalPercent > 0 ? (score / totalPercent) * 100 : 0,
    categories,
    byId,
    byLocation,
    unlockedScored,
    totalScored,
  };
}

/** Convenience accessors for the raw save (used outside the checklist). */
export function playerFlag(save: SilksongSave, key: string): boolean {
  return !!save.playerData?.[key];
}

export function getJournalKills(save: SilksongSave, name: string): number {
  const list = save.playerData?.EnemyJournalKillData?.list;
  if (!Array.isArray(list)) return 0;
  const entry = (list as JournalEntry[]).find((e) => e.Name === name);
  return isRecord(entry?.Record) ? entry.Record.Kills : 0;
}
