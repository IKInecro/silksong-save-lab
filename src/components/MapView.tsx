import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleCheck,
  ExternalLink,
  MapPin,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { MAP_DATA } from '../data';
import { useCompletion } from '../hooks';
import { useI18n } from '../i18n';
import { categoryLabel, groupLabel } from '../labels';
import { formatPct, truncate } from '../lib/format';
import { useSave } from '../state/SaveContext';
import type { MapCategory, MapMarker, TabId } from '../types';

const MAP_URL = 'https://mapgenie.io/hollow-knight-silksong/maps/pharloom';

const DEFAULT_CATS = [
  13533, // Bench
  13534, // Vendor
  13535, // Bellway Station
  13539, // Ventrica Station
  13544, // Lost Flea
  13545, // Mask Shard
  13548, // Spool Fragment
  13549, // Crest
  13550, // Silk Heart
  13567, // Tool
  13585, // Area Map
  13587, // Boss
];

const categoryById = new Map(MAP_DATA.categories.map((c) => [c.id, c]));
const regionById = new Map(MAP_DATA.regions.map((r) => [r.id, r]));
const groupById = new Map(MAP_DATA.groups.map((g) => [g.id, g]));

// Bounding box of every marker, padded so the edges of the map art are reachable.
const markerBounds = (() => {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const m of MAP_DATA.markers) {
    if (m.lat < minLat) minLat = m.lat;
    if (m.lat > maxLat) maxLat = m.lat;
    if (m.lng < minLng) minLng = m.lng;
    if (m.lng > maxLng) maxLng = m.lng;
  }
  return L.latLngBounds([minLat, minLng], [maxLat, maxLng]);
})();

const ATLAS_URL = `${import.meta.env.BASE_URL}mapgenie/atlas.png`;
// MapGenie's tile pyramid has gaps around the edges of the map art. Requesting
// those tiles would only produce 404s, so serve a transparent pixel instead.
const AVAILABLE_TILES = new Set(MAP_DATA.tiles.available ?? []);
const BLANK_TILE =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const ATLAS_CSS_WIDTH = 513;
const ATLAS_CSS_HEIGHT = 516;

function pinIcon(cat: MapCategory, state: 'done' | 'pending' | 'none') {
  const ratio = cat.sprite.ratio || 2;
  const w = Math.round(cat.sprite.w / ratio);
  const h = Math.round(cat.sprite.h / ratio);
  const x = cat.sprite.x / ratio;
  const y = cat.sprite.y / ratio;
  const html = `<span class="ssl-pin__body ssl-pin__body--${state}" style="width:${w}px;height:${h}px;background-image:url('${ATLAS_URL}');background-size:${ATLAS_CSS_WIDTH}px ${ATLAS_CSS_HEIGHT}px;background-position:-${x}px -${y}px"></span>${
    state === 'done' ? '<i class="ssl-pin__check" aria-hidden="true">✓</i>' : ''
  }`;
  return L.divIcon({
    className: 'ssl-pin',
    html,
    iconSize: [w, h],
    iconAnchor: [w / 2, h],
  });
}

type StatusFilter = 'all' | 'pending' | 'done';

export function MapView({ onNavigate }: { onNavigate: (tab: TabId) => void }) {
  const { t, lang } = useI18n();
  const { record } = useSave();
  const completion = useCompletion();

  const [activeCats, setActiveCats] = useState<Set<number>>(() => new Set(DEFAULT_CATS));
  const [openGroups, setOpenGroups] = useState<Record<number, boolean>>({});
  const [regionFilter, setRegionFilter] = useState<number | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<MapMarker | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const regionLayerRef = useRef<L.LayerGroup | null>(null);
  const iconCache = useRef<Map<string, L.DivIcon>>(new Map());

  // Create the Leaflet map once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const { initialView, tiles } = MAP_DATA;
    const map = L.map(containerRef.current, {
      center: [initialView.lat, initialView.lng],
      zoom: initialView.zoom,
      minZoom: 10,
      maxZoom: tiles.maxZoom + 1,
      zoomControl: false,
      attributionControl: false,
      maxBounds: markerBounds.pad(0.22),
      maxBoundsViscosity: 0.85,
      zoomSnap: 0.5,
      wheelPxPerZoomLevel: 90,
    });
    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const layer = L.tileLayer('', {
      minZoom: 10,
      maxZoom: tiles.maxZoom + 1,
      maxNativeZoom: tiles.maxZoom,
      minNativeZoom: 8,
      tileSize: 256,
      noWrap: true,
      bounds: markerBounds.pad(0.22),
      className: 'ssl-tile',
    });
    layer.getTileUrl = (coords: L.Coords) => {
      if (AVAILABLE_TILES.size > 0 && !AVAILABLE_TILES.has(`${coords.z}/${coords.y}/${coords.x}`)) {
        return BLANK_TILE;
      }
      const path = tiles.pattern
        .replace('{z}', String(coords.z))
        .replace('{y}', String(coords.y))
        .replace('{x}', String(coords.x));
      return `${import.meta.env.BASE_URL}${path}`;
    };
    layer.addTo(map);

    mapRef.current = map;
    markersLayerRef.current = L.layerGroup().addTo(map);
    regionLayerRef.current = L.layerGroup().addTo(map);

    const sizeTimer = window.setTimeout(() => map.invalidateSize(), 60);

    return () => {
      window.clearTimeout(sizeTimer);
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      regionLayerRef.current = null;
    };
  }, []);

  const needle = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    const list = MAP_DATA.markers.filter((m) => {
      if (needle) {
        if (!m.title.toLowerCase().includes(needle) && !m.desc.toLowerCase().includes(needle)) return false;
      } else if (!activeCats.has(m.cat)) {
        return false;
      }
      if (regionFilter !== 'all' && m.reg !== regionFilter) return false;
      if (statusFilter !== 'all' && completion) {
        const progress = completion.byLocation.get(m.id);
        if (!progress) return false;
        if (statusFilter === 'done' && !progress.unlocked) return false;
        if (statusFilter === 'pending' && progress.unlocked) return false;
      }
      return true;
    });
    if (completion) {
      // Draw finished markers first so unfinished ones stay on top.
      const rank = (m: MapMarker) => (completion.byLocation.get(m.id)?.unlocked ? 0 : 1);
      list.sort((a, b) => rank(a) - rank(b));
    }
    return list;
  }, [activeCats, regionFilter, statusFilter, needle, completion]);

  // Sync markers with Leaflet.
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const m of filtered) {
      const cat = categoryById.get(m.cat);
      if (!cat) continue;
      const progress = completion?.byLocation.get(m.id);
      const state: 'done' | 'pending' | 'none' = progress ? (progress.unlocked ? 'done' : 'pending') : 'none';
      const cacheKey = `${cat.id}:${state}`;
      let icon = iconCache.current.get(cacheKey);
      if (!icon) {
        icon = pinIcon(cat, state);
        iconCache.current.set(cacheKey, icon);
      }
      const marker = L.marker([m.lat, m.lng], {
        icon,
        title: m.title,
        riseOnHover: true,
        keyboard: false,
      });
      marker.on('click', () => setSelected(m));
      marker.addTo(layer);
    }
  }, [filtered, completion]);

  // Highlight the selected region and frame it.
  useEffect(() => {
    const map = mapRef.current;
    const layer = regionLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (regionFilter === 'all') return;
    const region = regionById.get(regionFilter);
    if (!region) return;
    for (const poly of region.polygons) {
      const latlngs = poly.map(([lng, lat]) => [lat, lng] as [number, number]);
      if (latlngs.length < 3) continue;
      L.polygon(latlngs, {
        color: '#e8c47a',
        weight: 1.4,
        opacity: 0.85,
        fillColor: '#e8c47a',
        fillOpacity: 0.045,
        interactive: false,
      }).addTo(layer);
    }
    const bounds = L.latLngBounds([]);
    for (const poly of region.polygons) {
      for (const [lng, lat] of poly) bounds.extend([lat, lng]);
    }
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [28, 28], animate: true });
  }, [regionFilter]);

  function toggleCat(id: number) {
    setActiveCats((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleGroup(groupId: number, enable: boolean) {
    const ids = MAP_DATA.categories.filter((c) => c.groupId === groupId).map((c) => c.id);
    setActiveCats((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (enable) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function resetFilters() {
    setActiveCats(new Set(DEFAULT_CATS));
    setRegionFilter('all');
    setStatusFilter('all');
    setQuery('');
    setSelected(null);
    const map = mapRef.current;
    if (map) {
      map.setView([MAP_DATA.initialView.lat, MAP_DATA.initialView.lng], MAP_DATA.initialView.zoom);
    }
  }

  function focusMarker(m: MapMarker) {
    setSelected(m);
    const map = mapRef.current;
    if (map) {
      const targetZoom = Math.max(map.getZoom(), 13.5);
      map.setView([m.lat, m.lng], targetZoom, { animate: true });
    }
  }

  const selectedCat = selected ? categoryById.get(selected.cat) : undefined;
  const selectedRegion = selected?.reg != null ? regionById.get(selected.reg) : undefined;
  const selectedProgress = selected && completion ? completion.byLocation.get(selected.id) : undefined;

  const sortedGroups = useMemo(
    () => [...MAP_DATA.groups].sort((a, b) => a.order - b.order || a.id - b.id),
    [],
  );

  const effectiveCats = needle ? null : activeCats;
  const searchResults = needle ? filtered.slice(0, 12) : [];

  return (
    <div className="page page--map">
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('app.name')}</div>
          <h1 className="page-title">{t('map.title')}</h1>
          <p className="page-sub">{t('map.sub')}</p>
        </div>
        <div className="page-head__badges">
          <span className="badge badge--gold">
            <MapPin size={13} /> {filtered.length} / {MAP_DATA.markers.length}
          </span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={resetFilters}>
            <RotateCcw size={14} /> {t('map.reset')}
          </button>
        </div>
      </div>

      <div className="map-layout">
        <aside className="map-side panel" aria-label={t('map.cats.title')}>
          <div className="map-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('map.searchPlaceholder')}
              aria-label={t('map.searchPlaceholder')}
            />
            {query ? (
              <button type="button" className="icon-btn" onClick={() => setQuery('')} aria-label={t('common.reset')}>
                <X size={15} />
              </button>
            ) : null}
          </div>
          {needle ? <p className="hint hint--tight">{t('map.searchAll')}</p> : null}

          {searchResults.length > 0 ? (
            <div className="search-results">
              <div className="search-results__title">{t('map.results', { n: filtered.length })}</div>
              <ul>
                {searchResults.map((m) => {
                  const cat = categoryById.get(m.cat);
                  return (
                    <li key={m.id}>
                      <button type="button" onClick={() => focusMarker(m)}>
                        <span className="cat-dot" style={{ background: cat?.color ?? '#999' }} />
                        <span>{truncate(m.title, 34)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {filtered.length > searchResults.length ? (
                <p className="hint hint--tight">{t('map.cats.more', { n: filtered.length - searchResults.length })}</p>
              ) : null}
            </div>
          ) : needle ? (
            <p className="hint">{t('map.noResults')}</p>
          ) : null}

          <div className="map-filter">
            <label htmlFor="map-region">{t('map.region.label')}</label>
            <select
              id="map-region"
              value={regionFilter === 'all' ? 'all' : String(regionFilter)}
              onChange={(e) => setRegionFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
            >
              <option value="all">{t('map.region.all')}</option>
              {MAP_DATA.regions.map((r) => (
                <option key={r.id} value={String(r.id)}>
                  {r.title}
                </option>
              ))}
            </select>
          </div>

          <div className="map-filter">
            <span className="map-filter__label">{t('map.status.label')}</span>
            <div className="mini-seg" role="group" aria-label={t('map.status.label')}>
              {(['all', 'pending', 'done'] as StatusFilter[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  className={statusFilter === s ? 'is-active' : ''}
                  disabled={!completion}
                  onClick={() => setStatusFilter(s)}
                  title={!completion ? t('map.status.noSave') : undefined}
                >
                  {t(`map.status.${s}` as 'map.status.all')}
                </button>
              ))}
            </div>
            {!completion ? <p className="hint hint--tight">{t('map.status.noSave')}</p> : null}
            {!record ? (
              <button type="button" className="link-btn" onClick={() => onNavigate('import')}>
                {t('nav.import')}
              </button>
            ) : null}
          </div>

          <div className="map-cats-head">
            <span className="map-filter__label">{t('map.cats.title')}</span>
            <span className="muted small">{t('map.cats.showing', { shown: filtered.length, total: MAP_DATA.markers.length })}</span>
            <div className="map-cats-head__actions">
              <button
                type="button"
                className="mini-btn"
                onClick={() => setActiveCats(new Set(MAP_DATA.categories.map((c) => c.id)))}
              >
                {t('map.cats.enableAll')}
              </button>
              <button type="button" className="mini-btn" onClick={() => setActiveCats(new Set())}>
                {t('map.cats.clearAll')}
              </button>
            </div>
          </div>

          <div className="cat-groups">
            {sortedGroups.map((group) => {
              const cats = MAP_DATA.categories.filter((c) => c.groupId === group.id);
              if (cats.length === 0) return null;
              const open = openGroups[group.id] ?? true;
              const activeCount = cats.filter((c) => activeCats.has(c.id)).length;
              const allOn = activeCount === cats.length;
              return (
                <div className="cat-group" key={group.id}>
                  <div className="cat-group__head">
                    <button
                      type="button"
                      className="cat-group__toggle"
                      onClick={() => setOpenGroups((prev) => ({ ...prev, [group.id]: !open }))}
                      aria-expanded={open}
                    >
                      {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                      <span>{groupLabel(group, lang)}</span>
                      <span className="muted small">
                        {activeCount}/{cats.length}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="mini-square"
                      onClick={() => toggleGroup(group.id, !allOn)}
                      title={allOn ? t('map.cats.clearAll') : t('map.cats.enableAll')}
                      aria-label={allOn ? t('map.cats.clearAll') : t('map.cats.enableAll')}
                    >
                      {allOn ? '−' : '+'}
                    </button>
                  </div>
                  {open ? (
                    <ul className="cat-list">
                      {cats.map((c) => (
                        <li key={c.id}>
                          <label className="cat-item">
                            <input
                              type="checkbox"
                              checked={activeCats.has(c.id)}
                              onChange={() => toggleCat(c.id)}
                            />
                            <span className="cat-dot" style={{ background: c.color }} />
                            <span className="cat-item__name">{categoryLabel(c, lang)}</span>
                            <span className="cat-item__count">{c.count}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              );
            })}
          </div>
          {effectiveCats ? null : (
            <p className="hint hint--tight">{t('map.searchAll')}</p>
          )}
        </aside>

        <div className="map-stage panel">
          <div ref={containerRef} className="map-canvas" role="application" aria-label={t('map.title')} />

          {completion ? (
            <div className="map-legend">
              <span>
                <i className="legend-dot legend-dot--done">✓</i> {t('map.status.legend.done')}
              </span>
              <span>
                <i className="legend-dot legend-dot--pending" /> {t('map.status.legend.pending')}
              </span>
            </div>
          ) : (
            <div className="map-legend">
              <span className="inline-icon">
                <MapPin size={13} /> {t('map.hint')}
              </span>
            </div>
          )}

          {selected ? (
            <div className="map-detail" role="dialog" aria-label={selected.title}>
              <button
                type="button"
                className="icon-btn map-detail__close"
                onClick={() => setSelected(null)}
                aria-label={t('common.close')}
              >
                <X size={16} />
              </button>
              {selectedCat ? (
                <div className="map-detail__cat">
                  <span className="cat-dot" style={{ background: selectedCat.color }} />
                  {categoryLabel(selectedCat, lang)}
                  {groupById.get(selectedCat.groupId) ? (
                    <span className="muted"> · {groupLabel(groupById.get(selectedCat.groupId)!, lang)}</span>
                  ) : null}
                </div>
              ) : null}
              <h3 className="map-detail__title">{selected.title}</h3>
              <div className="map-detail__meta">
                {selectedRegion ? (
                  <span className="badge badge--default">
                    <MapPin size={12} /> {selectedRegion.title}
                  </span>
                ) : (
                  <span className="badge badge--default">{t('map.regionUnknown')}</span>
                )}
                {selectedProgress ? (
                  <span className={`badge ${selectedProgress.unlocked ? 'badge--green' : 'badge--gold'}`}>
                    {selectedProgress.unlocked ? <Check size={12} /> : <Circle size={10} />}
                    {selectedProgress.unlocked ? t('map.detail.done') : t('map.detail.pending')}
                  </span>
                ) : null}
              </div>
              {selected.desc ? <p className="map-detail__desc">{selected.desc}</p> : null}

              {completion ? (
                selectedProgress && selectedProgress.items.length > 0 ? (
                  <div className="map-detail__tracked">
                    <div className="map-detail__label">{t('map.detail.tracked')}</div>
                    <ul>
                      {selectedProgress.items.map((item) => (
                        <li key={item.key} className={item.unlocked ? 'is-done' : ''}>
                          {item.unlocked ? <CircleCheck size={15} /> : <Circle size={15} />}
                          <span className="map-detail__item-name">{item.name}</span>
                          {item.percent > 0 ? (
                            <span className="map-detail__item-pct">
                              {t('map.detail.weight', { p: formatPct(item.percent, 2) })}
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="hint">{t('map.detail.untracked')}</p>
                )
              ) : null}

              <a
                className="btn btn--secondary btn--sm map-detail__link"
                href={`${MAP_URL}?locationIds=${selected.id}`}
                target="_blank"
                rel="noreferrer noopener"
              >
                <ExternalLink size={14} /> {t('map.detail.open')}
              </a>
            </div>
          ) : null}

          <div className="map-attr">{t('map.attribution')}</div>
        </div>
      </div>
    </div>
  );
}
