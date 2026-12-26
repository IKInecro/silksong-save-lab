import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  CircleAlert,
  CircleCheck,
  Download,
  FileCheck2,
  FileJson,
  Landmark,
  LockKeyhole,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  TriangleAlert,
} from 'lucide-react';
import { useI18n, type TKey } from '../i18n';
import { decodeSaveText, encodeSaveText } from '../lib/codec';
import { diffJson, type DiffEntry } from '../lib/diff';
import { downloadBytes, formatBytes, valuePreview } from '../lib/format';
import { validateSave } from '../lib/save';
import { useSave } from '../state/SaveContext';
import type { FlatBench } from '../data';
import type { JsonObject, SilksongSave, TabId } from '../types';
import { BenchPicker } from './BenchPicker';
import { QuickFields } from './QuickFields';
import { RawJsonEditor } from './RawJsonEditor';
import { Badge, Callout } from './ui';

type EditTab = 'bench' | 'quick' | 'json';
type EncryptResult = { kind: 'success'; outName: string; size: number } | { kind: 'error'; message: string };

const TABS: { id: EditTab; label: TKey; icon: typeof Landmark }[] = [
  { id: 'bench', label: 'edit.tab.bench', icon: Landmark },
  { id: 'quick', label: 'edit.tab.quick', icon: SlidersHorizontal },
  { id: 'json', label: 'edit.tab.json', icon: FileJson },
];

function baseName(fileName: string): string {
  return fileName.replace(/\.(dat|bin|sav)$/i, '');
}

export function editedFileName(fileName: string): string {
  return `${baseName(fileName)}.edited.dat`;
}

export function backupFileName(fileName: string): string {
  return `${baseName(fileName)}.backup.dat`;
}

export function EditorView({ onNavigate }: { onNavigate: (tab: TabId) => void }) {
  const { t } = useI18n();
  const { record, isDirty, updateData, resetData } = useSave();
  const [tab, setTab] = useState<EditTab>('bench');
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<EncryptResult | null>(null);
  const [backupDone, setBackupDone] = useState<string | null>(null);
  const [epoch, setEpoch] = useState(0);

  const draft = record?.data ?? null;
  const originalJson = record?.originalJson ?? '';
  const validation = useMemo(() => (draft ? validateSave(draft) : null), [draft]);
  const diffs = useMemo<DiffEntry[]>(
    () => (draft && originalJson ? diffJson(JSON.parse(originalJson), draft, 400) : []),
    [originalJson, draft],
  );

  // Any change to the draft invalidates a previous download confirmation.
  useEffect(() => {
    setResult(null);
  }, [draft]);

  const setPlayer = useCallback(
    (patch: JsonObject) => {
      if (!record) return;
      updateData({ ...record.data, playerData: { ...record.data.playerData, ...patch } });
    },
    [record, updateData],
  );

  if (!record || !draft || !validation) return null;

  const issues = validation.issues;
  const errorCount = issues.filter((i) => i.level === 'error').length;
  const warningCount = issues.filter((i) => i.level === 'warning').length;
  const canEncrypt = confirm && validation.ok;

  function applyBench(b: FlatBench) {
    if (!record) return;
    const patch: JsonObject = {
      respawnScene: b.scene,
      respawnMarkerName: b.marker,
      atBench: b.atBench,
      respawnType: b.respawnType,
      extraRestZone: b.extraRestZone,
    };
    if (b.mapZone != null) patch.mapZone = b.mapZone;
    setPlayer(patch);
  }

  function applyDraft(next: SilksongSave) {
    updateData(next);
  }

  function handleReset() {
    resetData();
    setConfirm(false);
    setBackupDone(null);
    setEpoch((n) => n + 1);
  }

  function handleBackup() {
    if (!record) return;
    const name = backupFileName(record.fileName);
    downloadBytes(record.bytes, name);
    setBackupDone(name);
  }

  function handleEncrypt() {
    if (!record || !validation || !validation.ok) return;
    try {
      const text = JSON.stringify(record.data);
      const bytes = encodeSaveText(text);
      const decoded = decodeSaveText(bytes);
      let roundTripOk = false;
      try {
        roundTripOk = JSON.stringify(JSON.parse(decoded)) === text;
      } catch {
        roundTripOk = false;
      }
      if (!roundTripOk) {
        setResult({ kind: 'error', message: t('edit.error.roundtrip') });
        return;
      }
      const outName = editedFileName(record.fileName);
      downloadBytes(bytes, outName);
      setResult({ kind: 'success', outName, size: bytes.length });
    } catch (err) {
      setResult({
        kind: 'error',
        message: t('edit.error.encode', { message: err instanceof Error ? err.message : String(err) }),
      });
    }
  }

  return (
    <div className="page page--editor">
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('app.name')}</div>
          <h1 className="page-title">{t('edit.title')}</h1>
          <p className="page-sub">{t('edit.sub')}</p>
        </div>
        <div className="page-head__badges">
          <Badge tone={isDirty ? 'red' : 'green'}>{isDirty ? t('edit.dirty') : t('edit.clean')}</Badge>
          <Badge tone={validation.ok ? 'green' : 'red'}>
            {validation.ok ? <ShieldCheck size={12} /> : <CircleAlert size={12} />}
            {validation.ok ? t('edit.valid') : t('edit.invalid')}
          </Badge>
        </div>
      </div>

      <div className="editor-layout">
        <div className="editor-main">
          <div className="editor-tabs panel" role="tablist" aria-label={t('edit.tabsLabel')}>
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={`editor-tab ${tab === id ? 'is-active' : ''}`}
                onClick={() => setTab(id)}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{t(label)}</span>
              </button>
            ))}
          </div>

          {tab === 'bench' ? <BenchPicker key={`bench-${epoch}`} draft={draft} onApply={applyBench} /> : null}
          {tab === 'quick' ? <QuickFields draft={draft} setPlayer={setPlayer} /> : null}
          <div hidden={tab !== 'json'}>
            <RawJsonEditor draft={draft} onApply={applyDraft} />
          </div>
        </div>

        <aside className="editor-side">
          <section className="panel edit-panel edit-apply">
            <h2 className="edit-panel__title">
              <ShieldCheck size={17} /> {t('edit.sideTitle')}
            </h2>
            <Callout tone="warn" title={t('edit.warn.title')}>
              <ul className="warn-list">
                <li>{t('edit.warn.1')}</li>
                <li>{t('edit.warn.2')}</li>
                <li>{t('edit.warn.3')}</li>
              </ul>
            </Callout>

            <label className={`check-row ${confirm ? 'is-checked' : ''}`}>
              <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
              <span>{t('edit.confirm')}</span>
            </label>

            <button
              type="button"
              className="btn btn--primary btn--block"
              onClick={handleEncrypt}
              disabled={!canEncrypt}
              title={!validation.ok ? t('edit.invalid') : !confirm ? t('edit.confirmHint') : undefined}
            >
              <LockKeyhole size={16} /> {t('edit.action.encrypt')}
            </button>
            <p className="hint hint--tight">{t('edit.action.verify')}</p>
            <p className="hint hint--tight">
              {t('edit.renameNote', { name: record.fileName, out: editedFileName(record.fileName) })}
            </p>

            {result?.kind === 'success' ? (
              <Callout
                tone="ok"
                className="edit-result"
                title={
                  <span className="inline-icon">
                    <BadgeCheck size={16} /> {t('edit.verified')}
                  </span>
                }
              >
                <p>{t('edit.success', { name: record.fileName })}</p>
                <p className="mono small">
                  <FileCheck2 size={13} /> {result.outName} · {formatBytes(result.size)}
                </p>
                <button type="button" className="link-btn" onClick={() => onNavigate('dashboard')}>
                  {t('import.openDashboard')} <ArrowRight size={13} />
                </button>
              </Callout>
            ) : null}
            {result?.kind === 'error' ? (
              <Callout tone="danger" className="edit-result">
                <p>{result.message}</p>
              </Callout>
            ) : null}

            <div className="edit-apply__row">
              <button type="button" className="btn btn--secondary btn--sm" onClick={handleBackup}>
                <Download size={15} /> {t('edit.action.backup')}
              </button>
              <button type="button" className="btn btn--danger-ghost btn--sm" onClick={handleReset} disabled={!isDirty}>
                <RotateCcw size={15} /> {t('edit.action.reset')}
              </button>
            </div>
            {backupDone ? (
              <p className="hint hint--tight is-ok">
                <CircleCheck size={14} /> {t('edit.backup.done', { name: backupDone })}
              </p>
            ) : null}
          </section>

          <section className="panel edit-panel">
            <h2 className="edit-panel__title">
              <FileJson size={17} /> {t('edit.diff.title')}
              {diffs.length > 0 ? <Badge tone="red">{t('edit.diff.count', { n: diffs.length })}</Badge> : null}
            </h2>
            {diffs.length === 0 ? (
              <p className="muted small">{t('edit.diff.none')}</p>
            ) : (
              <ul className="diff-list">
                {diffs.slice(0, 60).map((d, i) => (
                  <li key={`${d.path}-${i}`} className={`diff-item diff-item--${d.kind}`}>
                    <div className="diff-item__head">
                      <Badge tone={d.kind === 'changed' ? 'gold' : d.kind === 'added' ? 'green' : 'red'}>
                        {t(`edit.diff.kind.${d.kind}` as TKey)}
                      </Badge>
                      <code className="diff-item__path">{d.path || '(root)'}</code>
                    </div>
                    <div className="diff-item__vals mono">
                      {d.kind !== 'added' ? <span className="diff-item__before">{valuePreview(d.before, 72)}</span> : null}
                      {d.kind === 'changed' ? <ArrowRight size={12} aria-hidden="true" /> : null}
                      {d.kind !== 'removed' ? <span className="diff-item__after">{valuePreview(d.after, 72)}</span> : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {diffs.length > 60 ? (
              <p className="hint hint--tight">{t('edit.diff.more', { n: diffs.length - 60 })}</p>
            ) : null}
          </section>

          <section className="panel edit-panel">
            <h2 className="edit-panel__title">
              <ShieldCheck size={17} /> {t('edit.validation.title')}
              {errorCount > 0 ? <Badge tone="red">{t('edit.validation.errors', { n: errorCount })}</Badge> : null}
              {warningCount > 0 ? <Badge tone="gold">{t('edit.validation.warnings', { n: warningCount })}</Badge> : null}
            </h2>
            {issues.length === 0 ? (
              <p className="validation-ok">
                <CircleCheck size={15} /> {t('edit.validation.ok')}
              </p>
            ) : (
              <ul className="validation-list">
                {issues.map((issue, i) => (
                  <li key={`${issue.key}-${i}`} className={`validation-item validation-item--${issue.level}`}>
                    {issue.level === 'error' ? <CircleAlert size={15} /> : <TriangleAlert size={15} />}
                    <span>{t(issue.key as TKey, issue.params)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
