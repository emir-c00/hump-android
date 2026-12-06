/**
 * Takvim günü yardımcıları.
 * Tüm günler 'YYYY-MM-DD' metni olarak saklanır; hesaplar UTC gün numarasıyla yapılır,
 * böylece yaz saati geçişleri gün farklarını bozmaz.
 */
export type ISODate = string;

const DAY_MS = 86_400_000;

export function toDayNumber(date: ISODate): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function fromDayNumber(n: number): ISODate {
  const dt = new Date(n * DAY_MS);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Cihazın yerel saatine göre bugünün tarihi. */
export function todayISO(now: Date = new Date()): ISODate {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(date: ISODate, n: number): ISODate {
  return fromDayNumber(toDayNumber(date) + n);
}

/** b - a (gün) */
export function diffDays(a: ISODate, b: ISODate): number {
  return toDayNumber(b) - toDayNumber(a);
}

/** 0 = Pazar … 6 = Cumartesi (JS getDay ile aynı) */
export function weekday(date: ISODate): number {
  return new Date(toDayNumber(date) * DAY_MS).getUTCDay();
}

export function isValidISODate(value: unknown): value is ISODate {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return fromDayNumber(toDayNumber(value)) === value;
}

export function dateRange(start: ISODate, end: ISODate): ISODate[] {
  const out: ISODate[] = [];
  const a = toDayNumber(start);
  const b = toDayNumber(end);
  for (let n = a; n <= b; n++) out.push(fromDayNumber(n));
  return out;
}

export const WEEKDAYS_LONG = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
export const WEEKDAYS_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
/** Pazartesi ile başlayan görüntüleme sırası */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const asUTCDate = (date: ISODate) => new Date(toDayNumber(date) * DAY_MS);

const fmtShort = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtLong = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const fmtDayMonth = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** "3 Kas" */
export const formatShort = (date: ISODate) => fmtShort.format(asUTCDate(date));
/** "14 Mart 2027" */
export const formatLong = (date: ISODate) => fmtLong.format(asUTCDate(date));
/** "1 Aralık" */
export const formatDayMonth = (date: ISODate) => fmtDayMonth.format(asUTCDate(date));
/** "1 Aralık Salı" */
export const formatWithWeekday = (date: ISODate) => `${formatDayMonth(date)} ${WEEKDAYS_LONG[weekday(date)]}`;

/** Bugüne göre kısa göreli ifade: "bugün", "dün", "3 gün önce", "5 gün sonra" */
export function relativeDay(date: ISODate, today: ISODate): string {
  const d = diffDays(today, date);
  if (d === 0) return 'bugün';
  if (d === -1) return 'dün';
  if (d === 1) return 'yarın';
  return d < 0 ? `${-d} gün önce` : `${d} gün sonra`;
}
