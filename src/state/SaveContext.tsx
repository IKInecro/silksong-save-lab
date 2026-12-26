import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { SaveCodecError, decodeSaveText, sha256Hex } from '../lib/codec';
import { isSilksongSave } from '../lib/save';
import { base64ToBytes, bytesToBase64 } from '../lib/format';
import type { SilksongSave } from '../types';

export interface SaveRecord {
  fileName: string;
  bytes: Uint8Array;
  rawText: string;
  originalJson: string;
  original: SilksongSave;
  data: SilksongSave;
  sha256: string;
  loadedAt: number;
  source: 'file' | 'demo';
}

export type LoadResult =
  | { ok: true }
  | { ok: false; code: string; message: string };

interface SaveContextValue {
  record: SaveRecord | null;
  isDirty: boolean;
  loadFromBytes: (bytes: Uint8Array, fileName: string, source: 'file' | 'demo') => Promise<LoadResult>;
  loadDemo: () => Promise<LoadResult>;
  clear: () => void;
  updateData: (next: SilksongSave) => void;
  resetData: () => void;
}

const SaveContext = createContext<SaveContextValue | null>(null);
const STORAGE_KEY = 'ssl.save.v1';

interface StoredSave {
  v: 1;
  fileName: string;
  source: 'file' | 'demo';
  loadedAt: number;
  sha256: string;
  bytesB64: string;
  rawText: string;
  dataJson: string;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function readStored(): SaveRecord | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as StoredSave;
    if (!stored || stored.v !== 1 || typeof stored.rawText !== 'string') return null;
    const original = JSON.parse(stored.rawText) as SilksongSave;
    if (!isSilksongSave(original)) return null;
    const data = (stored.dataJson ? JSON.parse(stored.dataJson) : clone(original)) as SilksongSave;
    if (!isSilksongSave(data)) return null;
    const bytes = base64ToBytes(stored.bytesB64);
    return {
      fileName: stored.fileName || 'save.dat',
      bytes,
      rawText: stored.rawText,
      originalJson: JSON.stringify(original),
      original,
      data,
      sha256: stored.sha256 || '',
      loadedAt: stored.loadedAt || Date.now(),
      source: stored.source === 'demo' ? 'demo' : 'file',
    };
  } catch {
    return null;
  }
}

function writeStored(record: SaveRecord): boolean {
  try {
    const stored: StoredSave = {
      v: 1,
      fileName: record.fileName,
      source: record.source,
      loadedAt: record.loadedAt,
      sha256: record.sha256,
      bytesB64: bytesToBase64(record.bytes),
      rawText: record.rawText,
      dataJson: JSON.stringify(record.data),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    return true;
  } catch {
    // Storage may be full or unavailable (private mode). The app keeps working in memory.
    return false;
  }
}

export function SaveProvider({ children }: { children: ReactNode }) {
  const [record, setRecord] = useState<SaveRecord | null>(() => readStored());

  // Debounced persistence of the working draft.
  useEffect(() => {
    if (!record) return;
    const id = window.setTimeout(() => {
      writeStored(record);
    }, 400);
    return () => window.clearTimeout(id);
  }, [record]);

  const loadFromBytes = useCallback(
    async (bytes: Uint8Array, fileName: string, source: 'file' | 'demo'): Promise<LoadResult> => {
      let text: string;
      try {
        text = decodeSaveText(bytes);
      } catch (err) {
        if (err instanceof SaveCodecError) return { ok: false, code: `codec.${err.code}`, message: err.message };
        return { ok: false, code: 'generic', message: err instanceof Error ? err.message : String(err) };
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch (err) {
        return { ok: false, code: 'generic', message: err instanceof Error ? err.message : String(err) };
      }
      if (!isSilksongSave(parsed)) {
        return { ok: false, code: 'notSave', message: 'Not a Silksong save' };
      }
      let sha256 = '';
      try {
        sha256 = await sha256Hex(bytes);
      } catch {
        sha256 = '';
      }
      const copy = new Uint8Array(bytes.length);
      copy.set(bytes);
      const originalJson = JSON.stringify(parsed);
      const next: SaveRecord = {
        fileName: fileName || 'save.dat',
        bytes: copy,
        rawText: text,
        originalJson,
        original: clone(parsed),
        data: parsed,
        sha256,
        loadedAt: Date.now(),
        source,
      };
      setRecord(next);
      writeStored(next);
      return { ok: true };
    },
    [],
  );

  const loadDemo = useCallback(async (): Promise<LoadResult> => {
    try {
      const url = `${import.meta.env.BASE_URL}demo/demo-save.dat`;
      const res = await fetch(url);
      if (!res.ok) return { ok: false, code: 'fetchDemo', message: `HTTP ${res.status}` };
      const buf = await res.arrayBuffer();
      return loadFromBytes(new Uint8Array(buf), 'demo-save.dat', 'demo');
    } catch (err) {
      return { ok: false, code: 'fetchDemo', message: err instanceof Error ? err.message : String(err) };
    }
  }, [loadFromBytes]);

  const clear = useCallback(() => {
    setRecord(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const updateData = useCallback((next: SilksongSave) => {
    setRecord((current) => (current ? { ...current, data: next } : current));
  }, []);

  const resetData = useCallback(() => {
    setRecord((current) => (current ? { ...current, data: clone(current.original) } : current));
  }, []);

  const isDirty = useMemo(() => {
    if (!record) return false;
    return JSON.stringify(record.data) !== record.originalJson;
  }, [record]);

  const value = useMemo<SaveContextValue>(
    () => ({ record, isDirty, loadFromBytes, loadDemo, clear, updateData, resetData }),
    [record, isDirty, loadFromBytes, loadDemo, clear, updateData, resetData],
  );

  return <SaveContext.Provider value={value}>{children}</SaveContext.Provider>;
}

export function useSave(): SaveContextValue {
  const ctx = useContext(SaveContext);
  if (!ctx) throw new Error('useSave must be used inside SaveProvider');
  return ctx;
}

/** The working draft, or a harmless placeholder while no save is loaded. */
export function useDraft(): SilksongSave {
  const { record } = useSave();
  return record?.data ?? { playerData: { silk: 0 } };
}
