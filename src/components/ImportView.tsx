import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  Check,
  Clock,
  FileUp,
  LoaderCircle,
  LockKeyhole,
  MapPinned,
  PencilRuler,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCompletion, useStats } from '../hooks';
import { useI18n, type TKey } from '../i18n';
import { formatBytes, formatDateTime, formatDuration, formatPct } from '../lib/format';
import { useSave } from '../state/SaveContext';
import type { TabId } from '../types';
import { Callout } from './ui';

interface ImportError {
  code: string;
  detail?: string;
}

export function ImportView({ onNavigate }: { onNavigate: (tab: TabId) => void }) {
  const { t, lang } = useI18n();
  const { record, loadFromBytes, loadDemo, clear } = useSave();
  const completion = useCompletion();
  const stats = useStats();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState<'file' | 'demo' | null>(null);
  const [error, setError] = useState<ImportError | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const errorText = (err: ImportError) => {
    const key = `import.err.${err.code}` as TKey;
    const translated = t(key);
    return translated === key ? t('import.err.generic') : translated;
  };

  async function handleFile(file: File) {
    setError(null);
    setBusy('file');
    try {
      const buffer = await file.arrayBuffer();
      const result = await loadFromBytes(new Uint8Array(buffer), file.name, 'file');
      if (result.ok) {
        setConfirmClear(false);
        onNavigate('dashboard');
      } else {
        setError({ code: result.code, detail: result.message });
      }
    } catch (err) {
      setError({ code: 'generic', detail: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  }

  function onInputChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) void handleFile(file);
    e.target.value = '';
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (busy) return;
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  }

  async function handleDemo() {
    setError(null);
    setBusy('demo');
    try {
      const result = await loadDemo();
      if (result.ok) {
        setConfirmClear(false);
        onNavigate('dashboard');
      } else {
        setError({ code: result.code, detail: result.message });
      }
    } finally {
      setBusy(null);
    }
  }

  const features: { icon: typeof ShieldCheck; title: TKey; body: TKey }[] = [
    { icon: ShieldCheck, title: 'import.f1t', body: 'import.f1d' },
    { icon: MapPinned, title: 'import.f2t', body: 'import.f2d' },
    { icon: Upload, title: 'import.f3t', body: 'import.f3d' },
    { icon: PencilRuler, title: 'import.f4t', body: 'import.f4d' },
  ];

  return (
    <div className="page page--import">
      <section className="hero">
        <div className="hero__copy">
          <div className="eyebrow eyebrow--gold">{t('import.eyebrow')}</div>
          <h1 className="hero__title">
            <span>{t('import.title1')}</span>{' '}
            <em>{t('import.title2')}</em>
          </h1>
          <p className="hero__lead">{t('import.lead')}</p>
          <ul className="feature-list">
            {features.map((f) => (
              <li key={f.title} className="feature">
                <span className="feature__icon" aria-hidden="true">
                  <f.icon size={18} strokeWidth={1.9} />
                </span>
                <span className="feature__text">
                  <strong>{t(f.title)}</strong>
                  <span>{t(f.body)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="hero__card">
          <input
            ref={inputRef}
            id="save-file-input"
            type="file"
            accept=".dat,application/octet-stream"
            className="sr-only"
            onChange={onInputChange}
          />

          {record ? (
            <div className="active-save">
              <div className="active-save__head">
                <span className="success-ring" aria-hidden="true">
                  <Check size={20} strokeWidth={2.4} />
                </span>
                <div>
                  <h2>{t('import.active.title')}</h2>
                  <p className="muted small">
                    {record.fileName} · {formatBytes(record.bytes.length)} · {formatDateTime(record.loadedAt, lang)}
                  </p>
                </div>
                {record.source === 'demo' ? <span className="badge badge--violet">{t('demo.badge')}</span> : null}
              </div>

              <div className="active-save__stats">
                <div>
                  <span className="label">{t('score.title')}</span>
                  <strong>
                    {completion ? `${formatPct(completion.score, 2)}%` : '—'}
                    <small> / {completion ? formatPct(completion.totalPercent, 0) : 107}%</small>
                  </strong>
                </div>
                <div>
                  <span className="label">{t('stat.playtime')}</span>
                  <strong>{stats ? formatDuration(stats.playSeconds, lang) : '—'}</strong>
                </div>
                <div>
                  <span className="label">{t('nav.dashboard')}</span>
                  <strong>{stats ? t('dash.act', { n: stats.act }) : '—'}</strong>
                </div>
              </div>

              <div className="active-save__actions">
                <button type="button" className="btn btn--primary" onClick={() => onNavigate('dashboard')}>
                  {t('import.openDashboard')}
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => onNavigate('editor')}>
                  {t('import.openEditor')}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => inputRef.current?.click()}
                  disabled={busy !== null}
                >
                  {busy === 'file' ? <LoaderCircle size={16} className="spin" /> : <FileUp size={16} />}
                  {t('import.active.replace')}
                </button>
              </div>

              {record.source === 'demo' ? <p className="hint">{t('import.demoNote')}</p> : null}

              <div className="active-save__danger">
                <button
                  type="button"
                  className={`btn btn--danger-ghost ${confirmClear ? 'is-confirming' : ''}`}
                  onClick={() => {
                    if (confirmClear) {
                      clear();
                      setConfirmClear(false);
                      setError(null);
                    } else {
                      setConfirmClear(true);
                    }
                  }}
                >
                  <Trash2 size={15} />
                  {confirmClear ? `${t('import.clear')}?` : t('import.clear')}
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`dropzone ${dragging ? 'is-dragging' : ''} ${busy ? 'is-busy' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragEnter={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => {
                if (!busy) inputRef.current?.click();
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !busy) {
                  e.preventDefault();
                  inputRef.current?.click();
                }
              }}
            >
              <span className="dropzone__icon" aria-hidden="true">
                {busy === 'file' ? (
                  <LoaderCircle size={30} className="spin" />
                ) : (
                  <FileUp size={30} strokeWidth={1.6} />
                )}
              </span>
              <span className="dropzone__title">
                {busy === 'file' ? t('import.loading') : t('import.dropTitle')}
              </span>
              <span className="dropzone__sub">{t('import.dropSub')}</span>
              <span className="dropzone__formats">
                <code>user1.dat</code>
                <code>user1_1.0.30000.dat</code>
              </span>
            </div>
          )}

          {!record ? (
            <>
              <div className="divider">
                <span>{t('import.dropOr')}</span>
              </div>
              <button
                type="button"
                className="btn btn--secondary btn--block"
                onClick={handleDemo}
                disabled={busy !== null}
              >
                {busy === 'demo' ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />}
                {t('import.demo')}
              </button>
              <button
                type="button"
                className="link-btn"
                onClick={() => inputRef.current?.click()}
                disabled={busy !== null}
              >
                {t('import.dropSub')}
              </button>
            </>
          ) : null}

          {error ? (
            <Callout tone="danger" title={error.code === 'fetchDemo' ? t('import.err.fetchDemo') : t('import.err.title')}>
              <p>{errorText(error)}</p>
              {error.detail && error.code !== 'fetchDemo' ? <p className="mono small muted">{error.detail}</p> : null}
            </Callout>
          ) : null}

          <div className="trust-row">
            <LockKeyhole size={14} />
            <span>{t('privacy.badge')}</span>
          </div>
        </div>
      </section>

      <section className="info-grid">
        <article className="panel info-card">
          <h2 className="info-card__title">
            <span className="step-dot">1</span> {t('import.steps.title')}
          </h2>
          <ol className="steps">
            <li>
              <strong>{t('import.step1t')}</strong>
              <p>{t('import.step1d')}</p>
            </li>
            <li>
              <strong>{t('import.step2t')}</strong>
              <p>{t('import.step2d')}</p>
              <div className="path-box">
                <span className="path-box__label">{t('import.path.win')}</span>
                <code>{t('import.path.winNote')}</code>
                <span className="path-box__label">{t('import.path.linux')}</span>
                <code>{t('import.path.linuxNote')}</code>
              </div>
            </li>
            <li>
              <strong>{t('import.step3t')}</strong>
              <p>{t('import.step3d')}</p>
            </li>
            <li>
              <strong>{t('import.step4t')}</strong>
              <p>{t('import.step4d')}</p>
            </li>
          </ol>
        </article>

        <div className="info-stack">
          <article className="panel info-card">
            <h2 className="info-card__title">
              <ShieldCheck size={18} /> {t('import.privacy.title')}
            </h2>
            <p className="muted">{t('import.privacy.body')}</p>
            <ul className="check-list">
              <li>
                <Check size={15} /> {t('privacy.badge')}
              </li>
              <li>
                <Check size={15} /> {t('footer.disclaimer')}
              </li>
            </ul>
          </article>

          <article className="panel info-card">
            <h2 className="info-card__title">
              <Clock size={18} /> {t('import.format.title')}
            </h2>
            <p className="muted">{t('import.format.body')}</p>
            <div className="format-chips">
              <span className="format-chip">22 B header</span>
              <span className="format-chip">LEB128</span>
              <span className="format-chip">AES-256-ECB</span>
              <span className="format-chip">PKCS7</span>
              <span className="format-chip">0x0b</span>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
}
