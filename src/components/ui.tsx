import type { CSSProperties, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, CircleAlert, Info, ShieldCheck } from 'lucide-react';

export function ProgressBar({
  value,
  max = 100,
  tone = 'gold',
  thin = false,
  label,
}: {
  value: number;
  max?: number;
  tone?: 'gold' | 'red' | 'green' | 'blue';
  thin?: boolean;
  label?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div
      className={`progress ${thin ? 'progress--thin' : ''}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value * 100) / 100}
      aria-label={label}
    >
      <span className={`progress__fill progress__fill--${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Callout({
  tone = 'info',
  title,
  icon,
  children,
  className = '',
}: {
  tone?: 'info' | 'warn' | 'danger' | 'ok' | 'gold';
  title?: ReactNode;
  icon?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const fallbackIcon =
    tone === 'danger' || tone === 'warn' ? (
      tone === 'danger' ? <CircleAlert size={18} /> : <AlertTriangle size={18} />
    ) : tone === 'ok' ? (
      <ShieldCheck size={18} />
    ) : (
      <Info size={18} />
    );
  return (
    <div className={`callout callout--${tone} ${className}`}>
      <span className="callout__icon" aria-hidden="true">
        {icon ?? fallbackIcon}
      </span>
      <div className="callout__body">
        {title ? <div className="callout__title">{title}</div> : null}
        {children ? <div className="callout__content">{children}</div> : null}
      </div>
    </div>
  );
}

export function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  tone = 'default',
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'default' | 'gold' | 'red' | 'green' | 'blue';
}) {
  return (
    <div className={`stat-card stat-card--${tone}`}>
      <div className="stat-card__top">
        <span className="stat-card__icon" aria-hidden="true">
          <Icon size={17} strokeWidth={1.9} />
        </span>
        <span className="stat-card__label">{label}</span>
      </div>
      <div className="stat-card__value">{value}</div>
      {sub ? <div className="stat-card__sub">{sub}</div> : null}
    </div>
  );
}

export function Badge({
  children,
  tone = 'default',
  title,
  style,
}: {
  children: ReactNode;
  tone?: 'default' | 'gold' | 'red' | 'green' | 'blue' | 'violet';
  title?: string;
  style?: CSSProperties;
}) {
  return (
    <span className={`badge badge--${tone}`} title={title} style={style}>
      {children}
    </span>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  disabled = false,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; title?: string; icon?: ReactNode }[];
  ariaLabel?: string;
  disabled?: boolean;
}) {
  return (
    <div className={`segmented ${disabled ? 'is-disabled' : ''}`} role="tablist" aria-label={ariaLabel}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={value === opt.value}
          className={`segmented__btn ${value === opt.value ? 'is-active' : ''}`}
          onClick={() => onChange(opt.value)}
          disabled={disabled}
          title={opt.title}
        >
          {opt.icon}
          <span>{opt.label}</span>
        </button>
      ))}
    </div>
  );
}

export function FieldRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="field-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
