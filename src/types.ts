export type JsonObject = Record<string, any>;

export interface SavedEntry {
  Name: string;
  Data?: JsonObject | null;
}

export interface SceneEntry {
  SceneName: string;
  ID: string;
  Value: number | boolean;
  Mutator?: number;
}

export interface SceneList {
  serializedList?: SceneEntry[] | null;
}

export interface SilksongSave {
  playerData: JsonObject;
  sceneData?: {
    persistentBools?: SceneList | null;
    persistentInts?: SceneList | null;
    geoRocks?: SceneList | null;
  } | null;
}

/* ---------- Completion data ---------- */

export interface ParsingInfo {
  type: string;
  internalId?: any;
  unlockedBy?: ParsingInfo;
}
export type Parsing = ParsingInfo | ParsingInfo[];

export interface CompletionItemRaw {
  name: string;
  section: string;
  act: number;
  percent: number;
  parsing: Parsing;
  loc?: number;
  classicOnly?: boolean;
  steelOnly?: boolean;
}

export interface CompletionCategoryRaw {
  id: string;
  name: string;
  description: string;
  percent: number;
  items: CompletionItemRaw[];
}

export interface CompletionData {
  source: string;
  totalPercent: number;
  categories: CompletionCategoryRaw[];
}

/* ---------- Map data ---------- */

export interface MapMarker {
  id: number;
  cat: number;
  reg: number | null;
  title: string;
  desc: string;
  lat: number;
  lng: number;
}

export interface MapCategory {
  id: number;
  groupId: number;
  title: string;
  icon: string;
  order: number;
  count: number;
  color: string;
  sprite: { x: number; y: number; w: number; h: number; ratio: number };
}

export interface MapGroup {
  id: number;
  title: string;
  order: number;
}

export interface MapRegion {
  id: number;
  title: string;
  polygons: number[][][];
}

export interface MapData {
  source: string;
  attribution: { label: string; url: string };
  initialView: { lat: number; lng: number; zoom: number };
  tiles: { minZoom: number; maxZoom: number; pattern: string; available?: string[] };
  groups: MapGroup[];
  categories: MapCategory[];
  regions: MapRegion[];
  markers: MapMarker[];
}

/* ---------- Bench / respawn data ---------- */

export type BenchKind = 'bench' | 'tollbench' | 'bellbench' | 'spawn';

export interface BenchEntry {
  id: string;
  kind: BenchKind;
  scene: string;
  marker: string;
  mapZone: number | null;
  act?: number;
  atBench: boolean;
  respawnType: number;
  extraRestZone: number;
  acts: number[];
  flags: string[];
}

export interface BenchRegion {
  id: string;
  name: string;
  entries: BenchEntry[];
}

export interface BenchData {
  source: string;
  regions: BenchRegion[];
  mapZones: Record<string, string>;
}

export type TabId = 'import' | 'dashboard' | 'map' | 'checklist' | 'editor';
export type Lang = 'id' | 'en';
