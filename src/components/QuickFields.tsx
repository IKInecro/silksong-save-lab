import { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useI18n, type TKey } from '../i18n';
import { formatDurationLong } from '../lib/format';
import type { JsonObject, SilksongSave } from '../types';

interface NumberFieldProps {
  label: string;
  value: unknown;
  onCommit: (value: number) => void;
  hint?: string;
  step?: number;
  min?: number;
}

function NumberField({ label, value, onCommit, hint, step = 1, min }: NumberFieldProps) {
  const { t } = useI18n();
  const numeric = typeof value === 'number' && Number.isFinite(value) ? value : null;
  const [text, setText] = useState(numeric == null ? '' : String(numeric));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(numeric == null ? '' : String(numeric));
  }, [numeric, focused]);

  const trimmed = text.trim();
  const parsed = trimmed === '' ? null : Number(trimmed);
  const invalid = trimmed !== '' && (parsed == null || !Number.isFinite(parsed));

  return (
    <label className={`field ${invalid ? 'is-invalid' : ''} ${numeric == null && trimmed === '' ? 'is-empty' : ''}`}>
      <span className="field__label">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        value={text}
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          const n = next.trim() === '' ? NaN : Number(next);
          if (Number.isFinite(n)) onCommit(n);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setText(numeric == null ? '' : String(numeric));
        }}
      />
      {invalid ? (
        <span className="field__hint field__hint--bad">{t('edit.quick.invalidNumber')}</span>
      ) : hint ? (
        <span className="field__hint">{hint}</span>
      ) : null}
    </label>
  );
}

function TextField({
  label,
  value,
  onCommit,
  placeholder,
}: {
  label: string;
  value: unknown;
  onCommit: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <input
        type="text"
        value={typeof value === 'string' ? value : ''}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => onCommit(e.target.value)}
      />
    </label>
  );
}

const ABILITY_FLAGS: { key: string; labelKey: TKey }[] = [
  { key: 'hasBrolly', labelKey: 'ability.hasBrolly' },
  { key: 'hasDoubleJump', labelKey: 'ability.hasDoubleJump' },
  { key: 'hasDash', labelKey: 'ability.hasDash' },
  { key: 'hasWalljump', labelKey: 'ability.hasWalljump' },
  { key: 'hasNeedolin', labelKey: 'ability.hasNeedolin' },
  { key: 'hasHarpoonDash', labelKey: 'ability.hasHarpoonDash' },
  { key: 'HasBoundCrestUpgrader', labelKey: 'ability.HasBoundCrestUpgrader' },
  { key: 'hasSuperJump', labelKey: 'ability.hasSuperJump' },
];

const STATE_FLAGS: { key: string; labelKey: TKey }[] = [
  { key: 'act2Started', labelKey: 'flag.act2Started' },
  { key: 'act3_wokeUp', labelKey: 'flag.act3_wokeUp' },
  { key: 'atBench', labelKey: 'flag.atBench' },
];

export function QuickFields({
  draft,
  setPlayer,
}: {
  draft: SilksongSave;
  setPlayer: (patch: JsonObject) => void;
}) {
  const { t, lang } = useI18n();
  const p = draft.playerData;
  const playSeconds = typeof p.playTime === 'number' && Number.isFinite(p.playTime) ? p.playTime : 0;
  const mode = typeof p.permadeathMode === 'number' ? p.permadeathMode : 0;

  return (
    <div className="quick-fields">
      <p className="page-tip page-tip--tight">
        <SlidersHorizontal size={14} /> {t('edit.quick.note')}
      </p>

      <section className="panel edit-card">
        <h3 className="edit-card__title">{t('edit.quick.numbers')}</h3>
        <div className="field-grid">
          <NumberField label={t('edit.quick.geo')} value={p.geo} onCommit={(v) => setPlayer({ geo: v })} />
          <NumberField label={t('edit.quick.shards')} value={p.ShellShards} onCommit={(v) => setPlayer({ ShellShards: v })} />
          <NumberField label={t('edit.quick.silk')} value={p.silk} onCommit={(v) => setPlayer({ silk: v })} />
          <NumberField label={t('edit.quick.silkMax')} value={p.silkMax} onCommit={(v) => setPlayer({ silkMax: v })} />
          <NumberField label={t('edit.quick.health')} value={p.health} onCommit={(v) => setPlayer({ health: v })} />
          <NumberField label={t('edit.quick.maxHealth')} value={p.maxHealth} onCommit={(v) => setPlayer({ maxHealth: v })} />
          <NumberField
            label={t('edit.quick.playtime')}
            value={p.playTime}
            step={1}
            onCommit={(v) => setPlayer({ playTime: v })}
            hint={t('edit.quick.playtimeHint', { time: formatDurationLong(playSeconds, lang) })}
          />
          <NumberField
            label={t('edit.quick.completion')}
            value={p.completionPercentage}
            step={0.1}
            onCommit={(v) => setPlayer({ completionPercentage: v })}
            hint={t('edit.quick.completionHint')}
          />
        </div>
      </section>

      <section className="panel edit-card">
        <h3 className="edit-card__title">{t('edit.quick.respawnSection')}</h3>
        <div className="field-grid field-grid--three">
          <TextField label={t('edit.quick.respawnScene')} value={p.respawnScene} onCommit={(v) => setPlayer({ respawnScene: v })} placeholder="Peak_12" />
          <TextField
            label={t('edit.quick.respawnMarker')}
            value={p.respawnMarkerName}
            onCommit={(v) => setPlayer({ respawnMarkerName: v })}
            placeholder="RestBench (1)"
          />
          <NumberField label={t('edit.quick.mapZone')} value={p.mapZone} onCommit={(v) => setPlayer({ mapZone: v })} />
        </div>
      </section>

      <section className="panel edit-card">
        <div className="edit-card__head">
          <h3 className="edit-card__title">{t('edit.quick.flags')}</h3>
          <label className="inline-select">
            <span className="small muted">{t('edit.quick.mode')}</span>
            <select value={mode} onChange={(e) => setPlayer({ permadeathMode: Number(e.target.value) })}>
              <option value={0}>{t('edit.quick.modeClassic')}</option>
              <option value={1}>{t('edit.quick.modeSteel')}</option>
            </select>
          </label>
        </div>
        <p className="muted small">{t('edit.quick.flagsNote')}</p>

        <h4 className="subhead">{t('dash.abilities.title')}</h4>
        <div className="flag-grid">
          {ABILITY_FLAGS.map((f) => (
            <FlagToggle key={f.key} flagKey={f.key} label={t(f.labelKey)} on={!!p[f.key]} onToggle={() => setPlayer({ [f.key]: !p[f.key] })} />
          ))}
        </div>

        <h4 className="subhead">{t('edit.quick.flags')}</h4>
        <div className="flag-grid flag-grid--three">
          {STATE_FLAGS.map((f) => (
            <FlagToggle key={f.key} flagKey={f.key} label={t(f.labelKey)} on={!!p[f.key]} onToggle={() => setPlayer({ [f.key]: !p[f.key] })} />
          ))}
        </div>
      </section>
    </div>
  );
}

function FlagToggle({
  flagKey,
  label,
  on,
  onToggle,
}: {
  flagKey: string;
  label: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className={`flag-toggle ${on ? 'is-on' : ''}`}
      onClick={onToggle}
      title={flagKey}
    >
      <span className="flag-toggle__dot" aria-hidden="true" />
      <span className="flag-toggle__label">{label}</span>
      <span className="flag-toggle__state">{on ? 'ON' : 'OFF'}</span>
    </button>
  );
}
