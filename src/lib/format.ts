export function formatRs(value: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '-';
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}Rs ${Math.abs(rounded).toLocaleString('en-IN')}`;
}

export function formatQty(value: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '-';
  return Math.round(value).toLocaleString('en-IN');
}

export function formatPct(ratio: number, decimals = 0): string {
  if (typeof ratio !== 'number' || !Number.isFinite(ratio)) return '-';
  return `${(ratio * 100).toFixed(decimals)}%`;
}

export function formatTimestamp(iso: string): string {
  if (!iso || typeof iso !== 'string') return '-';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '-';
    return dt.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return '-';
  }
}

export function formatTimeClock(ms: number): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '-';
  try {
    const dt = new Date(ms);
    if (Number.isNaN(dt.getTime())) return '-';
    return dt.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '-';
  }
}
