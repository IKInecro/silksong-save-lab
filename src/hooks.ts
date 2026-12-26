import { useMemo } from 'react';
import { COMPLETION_DATA } from './data';
import { evaluateCompletion, type CompletionResult } from './lib/completion';
import { computeStats, type SaveStats } from './lib/save';
import { useSave } from './state/SaveContext';
import type { SilksongSave } from './types';

export function useCompletion(): CompletionResult | null {
  const { record } = useSave();
  const data = record?.data;
  return useMemo(() => (data ? evaluateCompletion(data, COMPLETION_DATA) : null), [data]);
}

export function useStats(save?: SilksongSave | null): SaveStats | null {
  const { record } = useSave();
  const data = save ?? record?.data;
  return useMemo(() => (data ? computeStats(data) : null), [data]);
}
