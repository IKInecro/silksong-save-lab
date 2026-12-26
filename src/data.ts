import type { BenchData, BenchEntry, CompletionData, MapData } from './types';

// Raw imports keep TypeScript from inferring huge literal types for the datasets.
import mapRaw from './data/map.json?raw';
import completionRaw from './data/completion.json?raw';
import benchesRaw from './data/benches.json?raw';

export const MAP_DATA = JSON.parse(mapRaw) as MapData;
export const COMPLETION_DATA = JSON.parse(completionRaw) as CompletionData;
export const BENCH_DATA = JSON.parse(benchesRaw) as BenchData;

export interface FlatBench extends BenchEntry {
  regionId: string;
  regionName: string;
}

export const ALL_BENCHES: FlatBench[] = BENCH_DATA.regions.flatMap((region) =>
  region.entries.map((entry) => ({ ...entry, regionId: region.id, regionName: region.name })),
);

/** Find the bench / respawn entry that matches the save's current respawn fields. */
export function findBenchForSave(
  scene: string,
  marker: string,
  mapZone: number | null,
): FlatBench | undefined {
  const candidates = ALL_BENCHES.filter((b) => b.scene === scene && b.marker === marker);
  if (candidates.length <= 1) {
    return candidates[0] ?? ALL_BENCHES.find((b) => b.scene === scene);
  }
  return candidates.find((b) => b.mapZone === mapZone) ?? candidates[0];
}

export function mapZoneName(mapZone: number | null): string | null {
  if (mapZone == null) return null;
  const zone = BENCH_DATA.mapZones[String(mapZone)];
  if (!zone) return null;
  return BENCH_DATA.regions.find((r) => r.id === zone)?.name ?? zone;
}
