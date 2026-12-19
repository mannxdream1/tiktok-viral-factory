export function timeAgo(iso?: string, now: number = Date.now()): string {
  if (!iso) return 'never';
  const d = (now - new Date(iso).getTime()) / 1000;
  if (Number.isNaN(d)) return '';
  if (d < 0) return timeUntil(iso, now);
  if (d < 45) return 'just now';
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  return `${Math.round(d / 86400)} d ago`;
}

export function timeUntil(iso?: string, now: number = Date.now()): string {
  if (!iso) return '';
  const d = (new Date(iso).getTime() - now) / 1000;
  if (d <= 0) return 'expired';
  if (d < 3600) return `in ${Math.max(1, Math.round(d / 60))} min`;
  if (d < 86400) return `in ${Math.round(d / 3600)} h`;
  return `in ${Math.round(d / 86400)} d`;
}

export function dateTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

/** "agent:video-production" -> "video-production" */
export function actorId(actor: string): string {
  return actor.startsWith('agent:') ? actor.slice(6) : actor;
}

export function humanize(s: string): string {
  return s.replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function summarizePayload(p?: Record<string, unknown>): { key: string; value: string }[] {
  if (!p) return [];
  return Object.entries(p).map(([key, v]) => ({
    key,
    value: Array.isArray(v) ? v.join(', ') : typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v),
  }));
}
