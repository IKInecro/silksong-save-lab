import { useDeferredValue, useMemo, useState } from 'react';
import { CircleCheck, Landmark, MapPin, Search, X } from 'lucide-react';
import { ALL_BENCHES, findBenchForSave, mapZoneName, type FlatBench } from '../data';
import { benchKindLabel } from '../labels';
import { useI18n, type TKey } from '../i18n';
import type { BenchKind, SilksongSave } from '../types';
import { Callout } from './ui';

const KIND_FILTERS: (BenchKind | 'all')[] = ['all', 'bench', 'tollbench', 'bellbench', 'spawn'];

const FLAG_KEYS: Record<string, TKey> = {
  temporary: 'edit.bench.flag.temporary',
  'flea-camp': 'edit.bench.flag.flea-camp',
  dlc: 'edit.bench.flag.dlc',
};

export function BenchPicker({
  draft,
  onApply,
}: {
  draft: SilksongSave;
  onApply: (bench: FlatBench) => void;
}) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const [kind, setKind] = useState<BenchKind | 'all'>('all');
  const [applied, setApplied] = useState<{ bench: FlatBench } | null>(null);
  const needle = deferred.trim().toLowerCase();

  const p = draft.playerData;
  const scene = typeof p.respawnScene === 'string' ? p.respawnScene : '';
  const marker = typeof p.respawnMarkerName === 'string' ? p.respawnMarkerName : '';
  const zone = typeof p.mapZone === 'number' && Number.isFinite(p.mapZone) ? p.mapZone : null;
  const currentBench = findBenchForSave(scene, marker, zone);

  const filtered = useMemo(() => {
    return ALL_BENCHES.filter((b) => {
      if (kind !== 'all' && b.kind !== kind) return false;
      if (!needle) return true;
      const haystack = `${b.regionName} ${b.scene} ${b.marker} ${b.id} ${b.kind}`.toLowerCase();
      return needle.split(/\s+/).every((part) => haystack.includes(part));
    });
  }, [kind, needle]);

  const grouped = useMemo(() => {
    const map = new Map<string, FlatBench[]>();
    for (const b of filtered) {
      const list = map.get(b.regionName);
      if (list) list.push(b);
      else map.set(b.regionName, [b]);
    }
    return [...map.entries()];
  }, [filtered]);

  const isCurrent = (b: FlatBench) => {
    if (b.scene !== scene || b.marker !== marker) return false;
    if (currentBench && b.id === currentBench.id) return true;
    return zone == null || b.mapZone == null || b.mapZone === zone;
  };

  function apply(b: FlatBench) {
    onApply(b);
    setApplied({ bench: b });
  }

  const kindLabel = (k: BenchKind | 'all') => (k === 'all' ? t('edit.bench.kind.all') : benchKindLabel(k, lang));

  return (
    <div className="bench-picker">
      <Callout tone="info" title={t('edit.bench.note.title')}>
        <p>{t('edit.bench.note.body')}</p>
      </Callout>

      <section className="panel bench-current">
        <div className="bench-current__head">
          <span className="eyebrow eyebrow--gold">
            <Landmark size={14} /> {t('edit.bench.current')}
          </span>
          {currentBench ? (
            <span className="badge badge--gold">{benchKindLabel(currentBench.kind, lang)}</span>
          ) : null}
        </div>
        {scene || marker ? (
          <div className="bench-current__scene">
            <code>{scene || '—'}</code>
            <span aria-hidden="true">·</span>
            <code>{marker || '—'}</code>
          </div>
        ) : (
          <p className="muted small">{t('edit.bench.currentNone')}</p>
        )}
        <dl className="bench-current__meta">
          <div>
            <dt>{t('dash.location.zone')}</dt>
            <dd>
              {zone ?? '—'}
              {zone != null && mapZoneName(zone) ? <span className="muted"> · {mapZoneName(zone)}</span> : null}
            </dd>
          </div>
          <div>
            <dt>{t('edit.bench.kindLabel')}</dt>
            <dd>
              {currentBench ? benchKindLabel(currentBench.kind, lang) : scene || marker ? t('edit.bench.notInList') : '—'}
            </dd>
          </div>
          <div>
            <dt>atBench</dt>
            <dd>
              <code>{String(!!p.atBench)}</code>
            </dd>
          </div>
          <div>
            <dt>respawnType</dt>
            <dd>
              <code>{String(p.respawnType ?? '—')}</code>
            </dd>
          </div>
        </dl>
        {applied ? (
          <Callout tone={applied.bench.kind === 'spawn' ? 'warn' : 'ok'} className="bench-applied">
            <p>
              <CircleCheck size={15} /> {t('edit.bench.applied')}:{' '}
              <strong>
                {applied.bench.regionName} — <code>{applied.bench.scene}</code> · <code>{applied.bench.marker}</code>
              </strong>
            </p>
            {applied.bench.kind === 'spawn' ? <p>{t('edit.bench.spawnWarn')}</p> : null}
          </Callout>
        ) : null}
      </section>

      <section className="panel bench-toolbar">
        <div className="map-search bench-toolbar__search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('edit.bench.search')}
            aria-label={t('edit.bench.search')}
          />
          {query ? (
            <button type="button" className="icon-btn" onClick={() => setQuery('')} aria-label={t('common.reset')}>
              <X size={15} />
            </button>
          ) : null}
        </div>
        <label className="bench-toolbar__kind">
          <span className="sr-only">{t('edit.bench.kindLabel')}</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as BenchKind | 'all')}>
            {KIND_FILTERS.map((k) => (
              <option key={k} value={k}>
                {kindLabel(k)}
              </option>
            ))}
          </select>
        </label>
        <span className="muted small bench-toolbar__count">
          {t('edit.bench.resultCount', { n: filtered.length, total: ALL_BENCHES.length })}
        </span>
      </section>

      {grouped.length === 0 ? (
        <div className="panel empty-state">
          <p>{t('edit.bench.empty')}</p>
        </div>
      ) : (
        <div className="bench-groups">
          {grouped.map(([regionName, benches]) => (
            <section className="panel bench-region" key={regionName}>
              <header className="bench-region__head">
                <h3>{regionName}</h3>
                <span className="muted small">{t('edit.bench.count', { n: benches.length })}</span>
              </header>
              <ul className="bench-list">
                {benches.map((b) => {
                  const current = isCurrent(b);
                  const spawn = b.kind === 'spawn';
                  return (
                    <li key={b.id}>
                      <button
                        type="button"
                        className={`bench-item ${current ? 'is-current' : ''} ${spawn ? 'bench-item--spawn' : ''}`}
                        onClick={() => apply(b)}
                        title={b.id}
                      >
                        <span className="bench-item__icon" aria-hidden="true">
                          {spawn ? <MapPin size={16} /> : <Landmark size={16} />}
                        </span>
                        <span className="bench-item__main">
                          <span className="bench-item__scene">
                            <code>{b.scene}</code>
                            <span className="bench-item__marker">{b.marker}</span>
                          </span>
                          <span className="bench-item__tags">
                            <span className={`badge ${spawn ? 'badge--default' : 'badge--gold'}`}>
                              {benchKindLabel(b.kind, lang)}
                            </span>
                            {b.mapZone != null ? (
                              <span className="bench-item__tag muted">
                                {mapZoneName(b.mapZone) ?? `Zone ${b.mapZone}`}
                              </span>
                            ) : null}
                            {b.acts.map((a) => (
                              <span className="bench-item__tag" key={a}>
                                {t('edit.bench.act', { acts: a })}
                              </span>
                            ))}
                            {b.flags.map((f) => (
                              <span className="bench-item__tag bench-item__tag--flag" key={f}>
                                {FLAG_KEYS[f] ? t(FLAG_KEYS[f]) : f}
                              </span>
                            ))}
                          </span>
                        </span>
                        <span className="bench-item__side">
                          {current ? (
                            <span className="badge badge--green">
                              <CircleCheck size={12} /> {t('edit.bench.currentTag')}
                            </span>
                          ) : (
                            <span className="bench-item__pick">{t('edit.bench.applied')}</span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <p className="page-tip small">{t('edit.bench.footer')}</p>
    </div>
  );
}
