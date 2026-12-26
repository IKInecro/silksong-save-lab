import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CircleAlert,
  Copy,
  FileCheck2,
  ListFilter,
  RotateCcw,
  TriangleAlert,
} from 'lucide-react';
import { useI18n, type TKey } from '../i18n';
import { validateSave } from '../lib/save';
import type { SilksongSave } from '../types';

type ParseState = { ok: true; value: unknown } | { ok: false; message: string };

function tryParse(text: string): ParseState {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export function RawJsonEditor({
  draft,
  onApply,
}: {
  draft: SilksongSave;
  onApply: (next: SilksongSave) => void;
}) {
  const { t } = useI18n();
  const draftJson = useMemo(() => JSON.stringify(draft), [draft]);
  const draftPretty = useMemo(() => JSON.stringify(draft, null, 2), [draft]);

  const [text, setText] = useState(draftPretty);
  const [syncedJson, setSyncedJson] = useState(draftJson);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);

  const baselinePretty = useMemo(() => {
    try {
      return JSON.stringify(JSON.parse(syncedJson), null, 2);
    } catch {
      return syncedJson;
    }
  }, [syncedJson]);

  const pending = text !== baselinePretty;
  const stale = draftJson !== syncedJson;

  // Adopt external draft changes (from the other tabs or a reset) when there is nothing pending here.
  useEffect(() => {
    if (!pending && draftJson !== syncedJson) {
      setText(draftPretty);
      setSyncedJson(draftJson);
    }
  }, [draftJson, draftPretty, pending, syncedJson]);

  useEffect(
    () => () => {
      if (copyTimer.current != null) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  const parsed = useMemo(() => tryParse(text), [text]);
  const validation = useMemo(
    () => (parsed.ok ? validateSave(parsed.value) : null),
    [parsed],
  );
  const errors = validation ? validation.issues.filter((i) => i.level === 'error') : [];
  const warnings = validation ? validation.issues.filter((i) => i.level === 'warning') : [];
  const structureOk = validation != null && validation.ok;
  const canApply = parsed.ok && structureOk && (pending || stale);

  function apply() {
    if (!parsed.ok || !structureOk) return;
    const next = parsed.value as SilksongSave;
    const nextJson = JSON.stringify(next);
    onApply(next);
    setSyncedJson(nextJson);
    setText(JSON.stringify(next, null, 2));
  }

  function format() {
    if (!parsed.ok) return;
    setText(JSON.stringify(parsed.value, null, 2));
  }

  function reload() {
    setText(draftPretty);
    setSyncedJson(draftJson);
  }

  async function copy() {
    const payload = parsed.ok ? JSON.stringify(parsed.value, null, 2) : text;
    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      const area = document.createElement('textarea');
      area.value = payload;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
      } catch {
        /* ignore */
      }
      area.remove();
    }
    setCopied(true);
    if (copyTimer.current != null) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
  }

  const messageFor = (issue: { key: string; params?: Record<string, string | number> }) =>
    t(issue.key as TKey, issue.params);

  return (
    <div className="raw-json">
      <p className="page-tip page-tip--tight">{t('edit.json.note')}</p>

      <div className="raw-json__bar panel">
        <button type="button" className="btn btn--primary btn--sm" onClick={apply} disabled={!canApply}>
          <FileCheck2 size={15} /> {t('edit.json.apply')}
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={format} disabled={!parsed.ok}>
          <ListFilter size={15} /> {t('edit.json.format')}
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={reload}>
          <RotateCcw size={15} /> {t('edit.json.reload')}
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => void copy()}>
          <Copy size={15} /> {copied ? t('common.copied') : t('edit.json.copy')}
        </button>
        <span className={`raw-json__state ${pending ? 'is-pending' : 'is-synced'}`}>
          {pending ? <TriangleAlert size={14} /> : <Check size={14} />}
          {pending ? t('edit.json.pending') : t('edit.json.inSync')}
        </span>
      </div>

      <textarea
        className={`raw-json__area ${!parsed.ok ? 'is-invalid' : ''}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        wrap="off"
        aria-label={t('edit.tab.json')}
      />

      <div className="raw-json__foot panel">
        {!parsed.ok ? (
          <p className="raw-json__msg is-bad">
            <CircleAlert size={15} /> {t('edit.json.invalid', { message: parsed.message })}
          </p>
        ) : structureOk ? (
          <p className="raw-json__msg is-good">
            <Check size={15} /> {t('edit.json.valid')}
            {warnings.length > 0 ? (
              <span className="muted small">
                {' '}
                · {t('edit.validation.warnings', { n: warnings.length })}
              </span>
            ) : null}
          </p>
        ) : (
          <div className="raw-json__msg is-bad">
            <p>
              <CircleAlert size={15} /> {t('edit.json.structureError')}
            </p>
            <ul>
              {errors.slice(0, 12).map((issue, i) => (
                <li key={`${issue.key}-${i}`}>{messageFor(issue)}</li>
              ))}
              {errors.length > 12 ? <li>…+{errors.length - 12}</li> : null}
            </ul>
          </div>
        )}
        {stale && pending ? (
          <p className="raw-json__msg is-warn">
            <TriangleAlert size={15} /> {t('edit.json.stale')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
