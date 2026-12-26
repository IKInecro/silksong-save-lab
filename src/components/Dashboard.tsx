import {
  ArrowRight,
  Bell,
  BookOpen,
  Bug,
  Check,
  Clock,
  Coins,
  Droplets,
  FileJson,
  Flag,
  Gem,
  Heart,
  Landmark,
  Layers,
  LockKeyhole,
  Map as MapIcon,
  MapPin,
  PencilRuler,
  Shield,
  Skull,
  Sparkles,
} from 'lucide-react';
import { findBenchForSave, mapZoneName } from '../data';
import { useCompletion, useStats } from '../hooks';
import { useI18n } from '../i18n';
import { benchKindLabel } from '../labels';
import {
  formatBytes,
  formatDateTime,
  formatDuration,
  formatDurationLong,
  formatNumber,
  formatPct,
} from '../lib/format';
import { useSave } from '../state/SaveContext';
import type { TabId } from '../types';
import { CompletionSummary } from './CompletionSummary';
import { Badge, FieldRow, StatCard } from './ui';

export function Dashboard({ onNavigate }: { onNavigate: (tab: TabId) => void }) {
  const { t, lang } = useI18n();
  const { record, isDirty } = useSave();
  const completion = useCompletion();
  const stats = useStats();
  if (!record || !completion || !stats) return null;

  const bench = findBenchForSave(stats.respawnScene, stats.respawnMarkerName, stats.mapZone);
  const zoneName = mapZoneName(stats.mapZone);
  const cat = (id: string) => completion.byId[id];
  const mask = cat('mask-shards');
  const spools = cat('spool-fragments');
  const fleas = cat('lost-fleas');
  const bellways = cat('bellways');
  const journal = cat('hunter-s-journal');
  const toolsCat = cat('tools');
  const crestsCat = cat('crests');
  const bosses = cat('bosses');

  const modeLabel = stats.permadeathMode === 0 ? t('dash.mode.classic') : t('dash.mode.steel');
  const ratio = (c: { done: number; total: number }) => `${c.done} / ${c.total}`;

  const unlockedCrests = crestsCat.items.filter((i) => i.unlocked);
  const unlockedTools = stats.tools;

  return (
    <div className="page page--dashboard">
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('app.name')}</div>
          <h1 className="page-title">{t('dash.title')}</h1>
          <p className="page-sub">{t('dash.sub')}</p>
        </div>
        <div className="page-head__badges">
          <Badge tone="gold">{t('dash.act', { n: stats.act })}</Badge>
          <Badge tone={stats.permadeathMode === 0 ? 'blue' : 'red'}>{modeLabel}</Badge>
          {record.source === 'demo' ? <Badge tone="violet">{t('demo.badge')}</Badge> : null}
          {isDirty ? <Badge tone="red">{t('edit.dirty')}</Badge> : null}
        </div>
      </div>

      <CompletionSummary result={completion} gameCompletion={stats.gameCompletion} />

      <section className="stat-grid" aria-label={t('dash.title')}>
        <StatCard
          icon={Clock}
          label={t('stat.playtime')}
          value={formatDuration(stats.playSeconds, lang)}
          sub={formatDurationLong(stats.playSeconds, lang)}
          tone="gold"
        />
        <StatCard
          icon={Flag}
          label={t('dash.file.mode')}
          value={t('dash.act', { n: stats.act })}
          sub={modeLabel}
        />
        <StatCard icon={Coins} label={t('stat.geo')} value={formatNumber(stats.geo, lang)} tone="gold" />
        <StatCard icon={Gem} label={t('stat.shards')} value={formatNumber(stats.shellShards, lang)} />
        <StatCard
          icon={Heart}
          label={t('stat.health')}
          value={`${stats.health} / ${stats.maxHealth}`}
          sub={`heartPieces ${stats.heartPieces}`}
          tone="red"
        />
        <StatCard
          icon={Droplets}
          label={t('stat.silk')}
          value={`${stats.silk} / ${stats.silkMax}`}
          sub={stats.spoolParts > 0 ? `silkSpoolParts ${stats.spoolParts}` : undefined}
          tone="red"
        />
        <StatCard
          icon={Shield}
          label={t('stat.mask')}
          value={ratio(mask)}
          sub={`${formatPct(mask.score, 2)}% / ${formatPct(mask.maxPercent, 0)}%`}
          tone="green"
        />
        <StatCard
          icon={Layers}
          label={t('stat.spools')}
          value={ratio(spools)}
          sub={`${formatPct(spools.score, 2)}% / ${formatPct(spools.maxPercent, 0)}%`}
          tone="blue"
        />
        <StatCard icon={Bug} label={t('stat.fleas')} value={ratio(fleas)} tone="gold" />
        <StatCard icon={Bell} label={t('stat.bellways')} value={ratio(bellways)} tone="gold" />
        <StatCard
          icon={MapIcon}
          label={t('stat.visited')}
          value={formatNumber(stats.scenesVisitedCount, lang)}
          sub={`${t('stat.mapped')}: ${formatNumber(stats.scenesMappedCount, lang)}`}
        />
        <StatCard
          icon={BookOpen}
          label={t('stat.journal')}
          value={ratio(journal)}
          sub={bosses.done > 0 ? `${t('stat.bosses')}: ${ratio(bosses)}` : undefined}
        />
      </section>

      <p className="page-tip">{t('dash.tip')}</p>

      <div className="dash-grid">
        <section className="panel dash-card">
          <div className="eyebrow eyebrow--gold">
            <MapPin size={14} /> {t('dash.section.location')}
          </div>
          <div className="respawn-card">
            <span className="respawn-card__icon" aria-hidden="true">
              <Landmark size={22} strokeWidth={1.8} />
            </span>
            <div className="respawn-card__body">
              <div className="respawn-card__title">
                <span>{bench?.regionName ?? zoneName ?? t('dash.location.zoneUnknown', { zone: stats.mapZone ?? '?' })}</span>
                {bench ? <Badge tone="gold">{benchKindLabel(bench.kind, lang)}</Badge> : null}
                <Badge tone={stats.atBench ? 'green' : 'default'}>
                  {stats.atBench ? t('dash.location.atBench') : t('dash.location.notAtBench')}
                </Badge>
              </div>
              <div className="respawn-card__scene">
                <code>{stats.respawnScene || '—'}</code>
                <span aria-hidden="true">·</span>
                <code>{stats.respawnMarkerName || '—'}</code>
              </div>
              {!bench ? <p className="muted small">{t('dash.location.unknownBench')}</p> : null}
            </div>
          </div>
          <dl className="field-list">
            <FieldRow label={t('dash.location.zone')}>
              {stats.mapZone ?? '—'}
              {zoneName ? <span className="muted"> · {zoneName}</span> : null}
            </FieldRow>
            <FieldRow label={t('dash.location.scene')}>
              <code>{stats.respawnScene || '—'}</code>
            </FieldRow>
            <FieldRow label={t('dash.location.marker')}>
              <code>{stats.respawnMarkerName || '—'}</code>
            </FieldRow>
            {bench ? <FieldRow label="ID bangku">{bench.id}</FieldRow> : null}
            {stats.heroCorpseScene ? (
              <FieldRow label={t('dash.location.corpse')}>
                <span className="inline-icon">
                  <Skull size={14} />
                  {t('dash.location.corpseValue', {
                    scene: stats.heroCorpseScene,
                    geo: stats.heroCorpseGeo ?? 0,
                  })}
                </span>
              </FieldRow>
            ) : null}
          </dl>
          <div className="dash-card__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onNavigate('map')}>
              <MapIcon size={15} /> {t('dash.location.viewMap')} <ArrowRight size={14} />
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onNavigate('editor')}>
              <PencilRuler size={15} /> {t('nav.editor')}
            </button>
          </div>
        </section>

        <section className="panel dash-card">
          <div className="eyebrow eyebrow--gold">
            <FileJson size={14} /> {t('dash.section.file')}
          </div>
          <dl className="field-list">
            <FieldRow label={t('dash.file.name')}>
              <span className="mono">{record.fileName}</span>
            </FieldRow>
            <FieldRow label={t('dash.file.size')}>{formatBytes(record.bytes.length)}</FieldRow>
            <FieldRow label={t('dash.file.sha')}>
              <span className="mono hash" title={record.sha256}>
                {record.sha256 || '—'}
              </span>
            </FieldRow>
            <FieldRow label={t('dash.file.loaded')}>{formatDateTime(record.loadedAt, lang)}</FieldRow>
            <FieldRow label={t('dash.file.source')}>
              {record.source === 'demo' ? t('dash.file.sourceDemo') : t('dash.file.sourceFile')}
            </FieldRow>
            <FieldRow label={t('dash.file.version')}>
              <code>{stats.version || '—'}</code>
            </FieldRow>
            <FieldRow label={t('dash.file.date')}>
              <code>{stats.saveDate || '—'}</code>
            </FieldRow>
            <FieldRow label={t('dash.file.revision')}>
              <code>{stats.revision ?? '—'}</code>
            </FieldRow>
            <FieldRow label={t('dash.file.mode')}>
              <Badge tone={stats.permadeathMode === 0 ? 'blue' : 'red'}>{modeLabel}</Badge>{' '}
              <Badge tone={isDirty ? 'red' : 'green'}>
                {isDirty ? t('dash.file.badge.edited') : t('dash.file.badge.original')}
              </Badge>
            </FieldRow>
          </dl>
        </section>

        <section className="panel dash-card dash-card--wide">
          <div className="eyebrow eyebrow--gold">
            <Sparkles size={14} /> {t('dash.section.equipment')}
          </div>

          <h3 className="subhead">{t('dash.abilities.title')}</h3>
          <div className="chip-wrap">
            {stats.abilities.map((a) => (
              <span key={a.key} className={`chip ${a.unlocked ? 'is-on' : 'is-off'}`}>
                {a.unlocked ? <Check size={13} /> : <LockKeyhole size={12} />}
                {t(`ability.${a.key}` as 'ability.hasDash')}
              </span>
            ))}
          </div>

          <div className="subhead-row">
            <h3 className="subhead">{t('dash.tools.title')}</h3>
            <span className="muted small">
              {t('dash.tools.count', { n: unlockedTools.length, total: toolsCat.total })}
            </span>
          </div>
          {unlockedTools.length > 0 ? (
            <div className="chip-wrap">
              {unlockedTools.map((tool) => (
                <span key={tool.name} className="chip is-on chip--plain" title={tool.name}>
                  {tool.name}
                  {tool.amount > 0 ? (
                    <span className="chip__amount">{t('dash.tools.amount', { n: tool.amount })}</span>
                  ) : null}
                </span>
              ))}
            </div>
          ) : (
            <p className="muted small">{t('dash.tools.none')}</p>
          )}

          <div className="subhead-row">
            <h3 className="subhead">{t('dash.crests.title')}</h3>
            <span className="muted small">
              {t('dash.crests.value', { n: crestsCat.done, total: crestsCat.total })}
            </span>
          </div>
          <div className="chip-wrap">
            {unlockedCrests.length > 0 ? (
              unlockedCrests.map((c) => (
                <span key={c.key} className="chip is-on chip--plain">
                  {c.name}
                </span>
              ))
            ) : (
              <span className="muted small">—</span>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
