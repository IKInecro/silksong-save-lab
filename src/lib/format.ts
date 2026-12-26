import type { Lang } from '../types';

export function formatDuration(seconds: number, lang: Lang): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const hu = lang === 'id' ? 'j' : 'h';
  const mu = lang === 'id' ? 'm' : 'm';
  const su = lang === 'id' ? 'd' : 's';
  if (h > 0) return `${h}${hu} ${m}${mu}`;
  if (m > 0) return `${m}${mu} ${s}${su}`;
  return `${s}${su}`;
}

export function formatDurationLong(seconds: number, lang: Lang): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const hu = lang === 'id' ? 'jam' : 'h';
  const mu = lang === 'id' ? 'menit' : 'm';
  const su = lang === 'id' ? 'detik' : 's';
  if (h > 0) return `${h} ${hu} ${m} ${mu} ${s} ${su}`;
  if (m > 0) return `${m} ${mu} ${s} ${su}`;
  return `${s} ${su}`;
}

export function formatNumber(value: number, lang: Lang): string {
  if (!Number.isFinite(value)) return '—';
  try {
    return new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-US').format(value);
  } catch {
    return String(value);
  }
}

export function formatPct(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  const v = Number(value.toFixed(digits));
  return String(v);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateTime(ts: number, lang: Lang): string {
  try {
    return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function valuePreview(value: unknown, max = 80): string {
  if (value === undefined) return '—';
  let text: string;
  if (typeof value === 'string') text = JSON.stringify(value);
  else if (typeof value === 'object' && value !== null) {
    try {
      text = JSON.stringify(value);
    } catch {
      text = String(value);
    }
  } else text = String(value);
  return truncate(text, max);
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function downloadBytes(bytes: Uint8Array, filename: string, mime = 'application/octet-stream'): void {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadText(text: string, filename: string, mime = 'application/json'): void {
  downloadBytes(new TextEncoder().encode(text), filename, mime);
}
