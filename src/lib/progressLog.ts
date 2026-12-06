/**
 * İlerleme günlüğü: her tartı, her ölçü (mezura ya da elle yağ oranı) ve her fotoğraf aynı gün
 * satırında. Her satır o günün trend kilosuyla eşlenir; fotoğrafta o gün ölçü yoksa en son ölçü
 * (tarihiyle) eşlenir, böylece her fotoğrafın kilosu ve yağ oranı görünür.
 */
import type { AppState, ISODate, Measurements, PhotoPose, PhotoRef, WeightTag } from '../types';
import type { EngineResult } from './engine';

export type LogFilter = 'all' | 'photos' | 'measurements';

export interface DatedValue {
  value: number;
  date: ISODate;
}

export interface BodyFatValue extends DatedValue {
  source: 'manual' | 'navy';
}

/** Bir güne eşlenen değerler: o günün trendi, tartısı ve o güne kadarki en son ölçüler */
export interface MatchedStats {
  date: ISODate;
  trend: number | null;
  scale: number | null;
  bodyFat: BodyFatValue | null;
  waist: DatedValue | null;
  neck: DatedValue | null;
  hip: DatedValue | null;
}

export interface ProgressEntry {
  date: ISODate;
  scale: number | null;
  trend: number | null;
  /** Trend kilonun bir önceki güne göre değişimi */
  change: number | null;
  tags: WeightTag[];
  /** Yalnızca bu gün girilen ölçüler */
  measurements: Measurements | null;
  bodyFat: { value: number; source: 'manual' | 'navy' } | null;
  photos: PhotoRef[];
  matched: MatchedStats;
}

export interface ProgressMonth {
  key: string;
  label: string;
  entries: ProgressEntry[];
}

export interface PhotoItem {
  ref: PhotoRef;
  date: ISODate;
  stats: MatchedStats;
}

interface Index {
  bf: (BodyFatValue | null)[];
  waist: (DatedValue | null)[];
  neck: (DatedValue | null)[];
  hip: (DatedValue | null)[];
}

/** Her gün için o güne kadarki en son ölçüler (tek geçiş) */
function buildIndex(result: EngineResult): Index {
  const idx: Index = { bf: [], waist: [], neck: [], hip: [] };
  let bf: BodyFatValue | null = null;
  let waist: DatedValue | null = null;
  let neck: DatedValue | null = null;
  let hip: DatedValue | null = null;
  for (const d of result.days) {
    if (d.bodyFat != null && d.bodyFatSource) bf = { value: d.bodyFat, date: d.date, source: d.bodyFatSource };
    if (d.waistCm != null) waist = { value: d.waistCm, date: d.date };
    if (d.neckCm != null) neck = { value: d.neckCm, date: d.date };
    if (d.hipCm != null) hip = { value: d.hipCm, date: d.date };
    idx.bf.push(bf);
    idx.waist.push(waist);
    idx.neck.push(neck);
    idx.hip.push(hip);
  }
  return idx;
}

function statsAt(result: EngineResult, idx: Index, date: ISODate): MatchedStats {
  const d = result.byDate.get(date);
  if (!d) return { date, trend: null, scale: null, bodyFat: null, waist: null, neck: null, hip: null };
  const i = d.index;
  return { date, trend: d.trend, scale: d.scale, bodyFat: idx.bf[i], waist: idx.waist[i], neck: idx.neck[i], hip: idx.hip[i] };
}

export function matchStats(result: EngineResult, date: ISODate): MatchedStats {
  return statsAt(result, buildIndex(result), date);
}

const monthFmt = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function monthLabel(key: string): string {
  const label = monthFmt.format(new Date(`${key}-01T00:00:00Z`));
  return label.charAt(0).toLocaleUpperCase('tr-TR') + label.slice(1);
}

function hasMeasurement(m: Measurements | undefined): boolean {
  return !!m && (m.waistCm != null || m.neckCm != null || m.hipCm != null || m.bodyFatPct != null);
}

/** Yeniden eskiye, aylara göre gruplanmış günlük */
export function progressLog(state: AppState, result: EngineResult, filter: LogFilter = 'all'): ProgressMonth[] {
  const idx = buildIndex(result);
  const months: ProgressMonth[] = [];
  const dates = Object.keys(state.logs)
    .filter((date) => date <= result.today.date)
    .sort()
    .reverse();
  for (const date of dates) {
    const log = state.logs[date];
    const weigh = log.weightKg != null;
    const photo = !!log.photos?.length;
    const measure = hasMeasurement(log.measurements);
    if (!weigh && !photo && !measure) continue;
    if (filter === 'photos' && !photo) continue;
    if (filter === 'measurements' && !measure) continue;
    const day = result.byDate.get(date);
    const prev = day && day.index > 0 ? result.days[day.index - 1].trend : null;
    const trend = day?.trend ?? null;
    const entry: ProgressEntry = {
      date,
      scale: log.weightKg ?? null,
      trend,
      change: trend != null && prev != null ? trend - prev : null,
      tags: log.tags ?? [],
      measurements: measure ? (log.measurements as Measurements) : null,
      bodyFat: day?.bodyFat != null && day.bodyFatSource ? { value: day.bodyFat, source: day.bodyFatSource } : null,
      photos: log.photos ?? [],
      matched: statsAt(result, idx, date),
    };
    const key = date.slice(0, 7);
    let m = months[months.length - 1];
    if (!m || m.key !== key) {
      m = { key, label: monthLabel(key), entries: [] };
      months.push(m);
    }
    m.entries.push(entry);
  }
  return months;
}

/** Tüm fotoğraflar eskiden yeniye, her biri o günün eşlenmiş değerleriyle */
export function photoTimeline(state: AppState, result: EngineResult): PhotoItem[] {
  const idx = buildIndex(result);
  const items: PhotoItem[] = [];
  for (const date of Object.keys(state.logs).sort()) {
    const photos = state.logs[date].photos;
    if (!photos?.length) continue;
    const stats = statsAt(result, idx, date);
    for (const ref of photos) items.push({ ref, date, stats });
  }
  return items;
}

export interface Comparison {
  days: number;
  trend: number | null;
  bodyFat: number | null;
  waist: number | null;
}

/** İki fotoğraf arasındaki fark (sonraki − önceki) */
export function compareStats(before: MatchedStats, after: MatchedStats): Comparison {
  const diff = (a: number | null | undefined, b: number | null | undefined) => (a != null && b != null ? b - a : null);
  const days = Math.round((Date.parse(`${after.date}T00:00:00Z`) - Date.parse(`${before.date}T00:00:00Z`)) / 86400000);
  return {
    days,
    trend: diff(before.trend, after.trend),
    bodyFat: diff(before.bodyFat?.value, after.bodyFat?.value),
    waist: diff(before.waist?.value, after.waist?.value),
  };
}

/** Karşılaştırma için varsayılan önceki fotoğraf: aynı pozdaki ilk fotoğraf, yoksa ilk fotoğraf */
export function baselineFor(items: PhotoItem[], current: PhotoItem): PhotoItem | null {
  const earlier = items.filter((p) => p.date < current.date);
  if (!earlier.length) return null;
  return earlier.find((p) => p.ref.pose === current.ref.pose) ?? earlier[0];
}

export const POSE_LABEL: Record<PhotoPose, string> = { front: 'Ön', side: 'Yan', back: 'Arka', other: 'Diğer' };
