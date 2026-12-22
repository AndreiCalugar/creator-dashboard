import { locale } from './i18n';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const day = () => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' });

export function fmt(value: number | null | undefined): string {
  return value == null ? '—' : compact.format(value);
}

export function fmtDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : day().format(date);
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function uid(): string {
  return crypto.randomUUID().slice(0, 8);
}

export function daysAgo(iso: string): number {
  return (Date.now() - new Date(iso).getTime()) / 86_400_000;
}

/** Median views per account, the baseline every post is compared with. */
export function medianViewsByAccount(posts: { accountId: string; metrics: { views: number | null } }[]) {
  const byAccount = new Map<string, number[]>();
  for (const post of posts) {
    if (post.metrics.views == null) continue;
    byAccount.set(post.accountId, [...(byAccount.get(post.accountId) ?? []), post.metrics.views]);
  }
  return new Map([...byAccount].map(([id, views]) => [id, median(views)]));
}

/** Monday 00:00 local time of the week containing `date`, shifted by whole weeks. */
export function weekStart(date: Date, offsetWeeks = 0): Date {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) + offsetWeeks * 7);
  return start;
}
