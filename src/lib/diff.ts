export interface DiffEntry {
  path: string;
  kind: 'changed' | 'added' | 'removed';
  before?: unknown;
  after?: unknown;
}

const MAX_DEPTH = 6;

/**
 * Produce a shallow-ish list of changed paths between two JSON values.
 * Arrays of primitives are compared as a whole; arrays of objects are compared by index
 * (up to a sane limit) so that edits inside long collections remain readable.
 */
export function diffJson(before: unknown, after: unknown, limit = 400): DiffEntry[] {
  const out: DiffEntry[] = [];
  walk(before, after, '', 0);
  return out;

  function push(entry: DiffEntry) {
    if (out.length < limit) out.push(entry);
  }

  function walk(a: unknown, b: unknown, path: string, depth: number) {
    if (Object.is(a, b)) return;
    const aIsObj = isPlain(a);
    const bIsObj = isPlain(b);
    const aIsArr = Array.isArray(a);
    const bIsArr = Array.isArray(b);

    if (aIsArr && bIsArr) {
      const aArr = a as unknown[];
      const bArr = b as unknown[];
      if (aArr.length === bArr.length && aArr.every((v) => !isPlain(v) && !Array.isArray(v))) {
        // primitive array: report whole-array changes (cheap + readable)
        if (aArr.some((v, i) => !Object.is(v, bArr[i]))) {
          push({ path, kind: 'changed', before: a, after: b });
        }
        return;
      }
      const max = Math.max(aArr.length, bArr.length);
      if (max > 5000) {
        if (aArr.length !== bArr.length) push({ path: `${path}.length`, kind: 'changed', before: aArr.length, after: bArr.length });
        return;
      }
      for (let i = 0; i < max; i++) {
        if (i >= aArr.length) push({ path: `${path}[${i}]`, kind: 'added', after: bArr[i] });
        else if (i >= bArr.length) push({ path: `${path}[${i}]`, kind: 'removed', before: aArr[i] });
        else walk(aArr[i], bArr[i], `${path}[${i}]`, depth + 1);
      }
      return;
    }

    if (aIsObj && bIsObj) {
      const aObj = a as Record<string, unknown>;
      const bObj = b as Record<string, unknown>;
      const keys = new Set([...Object.keys(aObj), ...Object.keys(bObj)]);
      if (depth > MAX_DEPTH) {
        if (JSON.stringify(a) !== JSON.stringify(b)) push({ path, kind: 'changed', before: a, after: b });
        return;
      }
      for (const key of keys) {
        const p = path ? `${path}.${key}` : key;
        if (!(key in aObj)) push({ path: p, kind: 'added', after: bObj[key] });
        else if (!(key in bObj)) push({ path: p, kind: 'removed', before: aObj[key] });
        else walk(aObj[key], bObj[key], p, depth + 1);
      }
      return;
    }

    if (path) {
      if (a === undefined) push({ path, kind: 'added', after: b });
      else if (b === undefined) push({ path, kind: 'removed', before: a });
      else push({ path, kind: 'changed', before: a, after: b });
    }
  }
}

function isPlain(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
