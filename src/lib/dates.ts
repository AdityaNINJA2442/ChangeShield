const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function isValidIsoYmd(iso: unknown): iso is string {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function parseISODate(iso: string): Date {
  const safe = typeof iso === 'string' ? iso : '';
  const [y, m, d] = safe.split('-').map(Number);
  return new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
}

export function formatISODate(dt: Date): string {
  if (!(dt instanceof Date) || Number.isNaN(dt.getTime())) return '-';
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(iso: string, days: number): string {
  if (!isValidIsoYmd(iso) || !Number.isFinite(days)) return iso;
  const dt = parseISODate(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatISODate(dt);
}

export function diffDaysISO(a: string, b: string): number {
  if (!isValidIsoYmd(a) || !isValidIsoYmd(b)) return 0;
  const da = parseISODate(a).getTime();
  const db = parseISODate(b).getTime();
  return Math.round((db - da) / 86400000);
}

export function isWorkingDayISO(iso: string, monSatOnly = true): boolean {
  if (!monSatOnly) return true;
  if (!isValidIsoYmd(iso)) return true;
  const day = parseISODate(iso).getUTCDay(); // 0 = Sun
  return day !== 0;
}

export function formatShortDate(iso: string): string {
  if (!isValidIsoYmd(iso)) return '-';
  const dt = parseISODate(iso);
  const d = dt.getUTCDate();
  const m = MONTHS[dt.getUTCMonth()];
  return `${d} ${m}`;
}

export function formatDisplayDate(iso: string): string {
  if (!isValidIsoYmd(iso)) return '-';
  const dt = parseISODate(iso);
  const d = dt.getUTCDate();
  const m = MONTHS[dt.getUTCMonth()];
  const y = dt.getUTCFullYear();
  return `${d} ${m} ${y}`;
}

export function formatDate(iso: string): string {
  return formatDisplayDate(iso);
}

export function formatWeekdayShortDate(iso: string): string {
  if (!isValidIsoYmd(iso)) return '-';
  const dt = parseISODate(iso);
  const w = WEEKDAYS_LONG[dt.getUTCDay()];
  const d = dt.getUTCDate();
  const m = MONTHS[dt.getUTCMonth()];
  return `${w} ${d} ${m}`;
}

export function formatWeekdayDisplayDate(iso: string): string {
  if (!isValidIsoYmd(iso)) return '-';
  const dt = parseISODate(iso);
  const w = WEEKDAYS_SHORT[dt.getUTCDay()];
  const d = dt.getUTCDate();
  const m = MONTHS[dt.getUTCMonth()];
  const y = dt.getUTCFullYear();
  return `${w} ${d} ${m} ${y}`;
}

export function listHorizonDates(startIso: string, horizonDays: number): string[] {
  if (!isValidIsoYmd(startIso) || !Number.isFinite(horizonDays) || horizonDays <= 0) return [];
  const result: string[] = [];
  for (let i = 0; i < horizonDays; i++) {
    result.push(addDaysISO(startIso, i));
  }
  return result;
}
