import { useDeferredValue, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleCheck,
  ExternalLink,
  ListFilter,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { useCompletion } from '../hooks';
import { useI18n } from '../i18n';
import { completionCategoryLabel, sectionLabel } from '../labels';
import { formatPct } from '../lib/format';
import type { CompletionCategoryResult, CompletionItemResult } from '../lib/completion';
import { Badge, Callout, ProgressBar, Segmented } from './ui';

type ListFilterMode = 'all' | 'pending' | 'done';
const MAP_URL = 'https://mapgenie.io/hollow-knight-silksong/maps/pharloom';
const INITIAL_VISIBLE = 36;

export function ChecklistView() {
  const { t, lang } = useI18n();
  const completion = useCompletion();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilter] = useState<ListFilterMode>('all');
  const [onlyScored, setOnlyScored] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [limits, setLimits] = useState<Record<string, number>>({});

  const needle = deferredQuery.trim().toLowerCase();
  const narrowed = needle !== '' || filter !== 'all' || onlyScored;

  const cats = useMemo(() => {
    if (!completion) return [];
    return completion.categories.filter((cat) => {
      if (onlyScored && cat.maxPercent <= 0) return false;
      if (!narrowed) return true;
      if (needle && !catMatch(cat, needle, lang)) {
        // Category may still have matching items even if its own name does not.
        return cat.items.some((item) => itemMatch(item, needle, cat, lang));
      }
      return true;
    });
  }, [completion, onlyScored, narrowed, needle, lang]);

  const itemMatches = (item: CompletionItemResult, cat: CompletionCategoryResult): boolean => {
    if (filter === 'pending' && item.unlocked) return false;
    if (filter === 'done' && !item.unlocked) return false;
    if (needle) return itemMatch(item, needle, cat, lang);
    return true;
  };

  if (!completion) return null;

  const visibleItems = (cat: CompletionCategoryResult) => cat.items.filter((item) => itemMatches(item, cat));

  const matches = cats.map((cat) => {
    const items = visibleItems(cat);
    return { cat, items };
  });
  const shownCats = matches.filter(({ cat, items }) => {
    if (!narrowed) return true;
    if (items.length > 0) return true;
    return !needle && cat.maxPercent > 0;
  });

  function toggle(id: string) {
    setOpen((prev) => ({ ...prev, [id]: !(prev[id] ?? (isOpenByDefault(id) || narrowed)) }));
  }

  function isOpenByDefault(id: string): boolean {
    return (completion?.byId[id]?.maxPercent ?? 0) > 0;
  }

  function isOpen(id: string): boolean {
    return open[id] ?? (isOpenByDefault(id) || narrowed);
  }

  function expandAll() {
    const next: Record<string, boolean> = {};
    for (const c of cats) next[c.id] = true;
    setOpen(next);
  }

  function collapseAll() {
    const next: Record<string, boolean> = {};
    for (const c of cats) next[c.id] = false;
    setOpen(next);
  }

  function resetFilters() {
    setQuery('');
    setFilter('all');
    setOnlyScored(false);
  }

  const topCats = [...matches]
    .filter(({ cat }) => cat.maxPercent > 0)
    .sort((a, b) => b.cat.score - a.cat.score);

  return (
    <div className="page page--checklist">
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('app.name')}</div>
          <h1 className="page-title">{t('list.title')}</h1>
          <p className="page-sub">{t('list.sub')}</p>
        </div>
        <div className="page-head__badges">
          <Badge tone="gold">
            {formatPct(completion.score, 2)}% / {formatPct(completion.totalPercent, 0)}%
          </Badge>
          <Badge tone="default">{t('list.mode', { mode: completion.mode === 'classic' ? t('dash.mode.classic') : t('dash.mode.steel') })}</Badge>
        </div>
      </div>

      <section className="panel score-strip">
        <div className="score-strip__score">
          <span className="score-strip__value">{formatPct(completion.score, 2)}%</span>
          <div className="score-strip__info">
            <span className="muted small">{t('score.model', { max: formatPct(completion.totalPercent, 0) })}</span>
            <span className="small">
              {t('list.itemsDone', { done: completion.unlockedScored, total: completion.totalScored })}
            </span>
          </div>
        </div>
        <div className="score-strip__bars">
          {topCats.map(({ cat }) => (
            <div className="score-strip__bar" key={cat.id} title={`${completionCategoryLabel(cat.id, cat.name, lang)}: ${formatPct(cat.score, 2)} / ${formatPct(cat.maxPercent, 0)}%`}>
              <span className="score-strip__bar-label">{completionCategoryLabel(cat.id, cat.name, lang)}</span>
              <ProgressBar value={cat.score} max={cat.maxPercent} tone="red" thin />
              <span className="score-strip__bar-val">
                {formatPct(cat.score, 2)}
                <span className="muted">/{formatPct(cat.maxPercent, 0)}</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel list-toolbar">
        <div className="list-toolbar__row">
          <div className="map-search list-toolbar__search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('list.searchPlaceholder')}
              aria-label={t('list.searchPlaceholder')}
            />
            {query ? (
              <button type="button" className="icon-btn" onClick={() => setQuery('')} aria-label={t('common.reset')}>
                <X size={15} />
              </button>
            ) : null}
          </div>
          <Segmented<ListFilterMode>
            value={filter}
            onChange={setFilter}
            ariaLabel={t('map.status.label')}
            options={[
              { value: 'all', label: t('list.filter.all') },
              { value: 'pending', label: t('list.filter.pending') },
              { value: 'done', label: t('list.filter.done') },
            ]}
          />
          <button
            type="button"
            className={`toggle-chip ${onlyScored ? 'is-on' : ''}`}
            aria-pressed={onlyScored}
            onClick={() => setOnlyScored((v) => !v)}
          >
            <ListFilter size={14} /> {t('list.onlyScored')}
          </button>
          <div className="list-toolbar__bulk">
            <button type="button" className="mini-btn" onClick={expandAll}>
              {t('list.expandAll')}
            </button>
            <button type="button" className="mini-btn" onClick={collapseAll}>
              {t('list.collapseAll')}
            </button>
            {narrowed ? (
              <button type="button" className="mini-btn" onClick={resetFilters}>
                {t('common.reset')}
              </button>
            ) : null}
          </div>
        </div>
      </section>

      <Callout tone="gold" title={t('list.note.title')}>
        <p>{t('list.note.body')}</p>
        <p className="muted small">{t('list.note.source')}</p>
      </Callout>

      {shownCats.length === 0 ? (
        <div className="panel empty-state">
          <p>{t('list.noMatch')}</p>
        </div>
      ) : (
        <div className="list-cats">
          {shownCats.map(({ cat, items }) => {
            const opened = isOpen(cat.id);
            const limit = narrowed ? Math.max(INITIAL_VISIBLE, 60) : (limits[cat.id] ?? INITIAL_VISIBLE);
            const visible = items.slice(0, limit);
            const scored = cat.maxPercent > 0;
            const sections: { name: string; items: CompletionItemResult[] }[] = [];
            for (const item of visible) {
              let section = sections.find((s) => s.name === item.section);
              if (!section) {
                section = { name: item.section, items: [] };
                sections.push(section);
              }
              section.items.push(item);
            }
            return (
              <section key={cat.id} className={`panel list-cat ${scored ? 'list-cat--scored' : 'list-cat--extra'}`}>
                <button
                  type="button"
                  className="list-cat__head"
                  aria-expanded={opened}
                  onClick={() => toggle(cat.id)}
                >
                  <span className="list-cat__chevron" aria-hidden="true">
                    {opened ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </span>
                  <span className="list-cat__title-wrap">
                    <span className="list-cat__title">{completionCategoryLabel(cat.id, cat.name, lang)}</span>
                    <span className="list-cat__meta">
                      {scored ? (
                        <Badge tone="gold">{t('list.weight', { p: formatPct(cat.maxPercent, 0) })}</Badge>
                      ) : (
                        <Badge tone="default">{t('list.extraTag')}</Badge>
                      )}
                      {narrowed && items.length !== cat.total ? (
                        <span className="muted small">
                          {items.length} / {cat.total}
                        </span>
                      ) : (
                        <span className="muted small">{t('list.itemsDone', { done: cat.done, total: cat.total })}</span>
                      )}
                    </span>
                  </span>
                  <span className="list-cat__score">
                    {scored ? (
                      <>
                        <span className="list-cat__score-val">
                          {formatPct(cat.score, 2)}
                          <span className="muted small"> / {formatPct(cat.maxPercent, 0)}%</span>
                        </span>
                        <ProgressBar value={cat.score} max={cat.maxPercent} tone={cat.score >= cat.maxPercent ? 'green' : 'red'} thin />
                      </>
                    ) : (
                      <span className="list-cat__score-val">
                        {cat.done}
                        <span className="muted small"> / {cat.total}</span>
                      </span>
                    )}
                  </span>
                </button>

                {opened ? (
                  <div className="list-cat__body">
                    {items.length === 0 ? (
                      <p className="muted small list-cat__empty">{t('list.noMatch')}</p>
                    ) : (
                      sections.map((section) => (
                        <div className="list-section" key={section.name}>
                          <h3 className="list-section__title">{sectionLabel(section.name, lang)}</h3>
                          <ul className="list-items">
                            {section.items.map((item) => (
                              <li key={item.key} className={`list-item ${item.unlocked ? 'is-done' : 'is-missing'}`}>
                                <span className="list-item__icon" aria-hidden="true">
                                  {item.unlocked ? <CircleCheck size={17} /> : <Circle size={17} />}
                                </span>
                                <span className="list-item__name">{item.name}</span>
                                {item.excluded ? (
                                  <span className="list-item__tag muted small">{t('list.excluded')}</span>
                                ) : null}
                                {item.act > 0 && item.percent > 0 ? (
                                  <span className="list-item__tag">{t('list.act', { n: item.act })}</span>
                                ) : null}
                                {item.percent > 0 ? (
                                  <span className="list-item__pct">{t('list.weight', { p: formatPct(item.percent, 2) })}</span>
                                ) : null}
                                <span className="list-item__status small">
                                  {item.unlocked ? t('list.status.done') : t('list.status.pending')}
                                </span>
                                {typeof item.loc === 'number' && item.loc > 0 ? (
                                  <a
                                    className="list-item__link"
                                    href={`${MAP_URL}?locationIds=${item.loc}`}
                                    target="_blank"
                                    rel="noreferrer noopener"
                                    aria-label={t('map.detail.open')}
                                    title={t('map.detail.open')}
                                  >
                                    <MapPin size={14} />
                                    <ExternalLink size={11} />
                                  </a>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))
                    )}

                    {items.length > INITIAL_VISIBLE ? (
                      <div className="list-cat__more">
                        {items.length > limit ? (
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => setLimits((prev) => ({ ...prev, [cat.id]: limit + 120 }))}
                          >
                            {t('list.moreItems', { n: Math.min(120, items.length - limit) })}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => setLimits((prev) => ({ ...prev, [cat.id]: INITIAL_VISIBLE }))}
                          >
                            {t('list.showLess')}
                          </button>
                        )}
                        <span className="muted small">
                          {Math.min(limit, items.length)} / {items.length}
                        </span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      )}

      {cats.some((c) => c.items.some((i) => i.unlocked)) ? (
        <p className="page-tip">
          <Check size={14} /> {t('dash.tip')}
        </p>
      ) : null}
    </div>
  );
}

function itemMatch(item: CompletionItemResult, needle: string, cat: CompletionCategoryResult, lang: 'id' | 'en'): boolean {
  if (item.name.toLowerCase().includes(needle)) return true;
  if (completionCategoryLabel(cat.id, cat.name, lang).toLowerCase().includes(needle)) return true;
  if (sectionLabel(item.section, lang).toLowerCase().includes(needle)) return true;
  return false;
}

function catMatch(cat: CompletionCategoryResult, needle: string, lang: 'id' | 'en'): boolean {
  return completionCategoryLabel(cat.id, cat.name, lang).toLowerCase().includes(needle) || cat.name.toLowerCase().includes(needle);
}
