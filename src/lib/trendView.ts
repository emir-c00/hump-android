/**
 * Takip & Analiz sekmesi için kilo grafiği verisi: zaman aralığı, günlük/haftalık görünüm,
 * aralık ortalaması ve farkı. Tartı, ölçü ve fotoğraf günlüğü: progressLog.ts.
 */
import type { ISODate, WeightTag } from '../types';
import type { EngineResult } from './engine';
import { addDays } from './date';
import { weekStartOf } from './weekPlan';

export type RangeId = '1H' | '1A' | '3A' | '6A' | '1Y' | 'all';
export type Granularity = 'daily' | 'weekly';

export const RANGES: { id: RangeId; label: string; days: number | null; name: string }[] = [
  { id: '1H', label: '1H', days: 7, name: 'Son 1 hafta' },
  { id: '1A', label: '1A', days: 30, name: 'Son 1 ay' },
  { id: '3A', label: '3A', days: 91, name: 'Son 3 ay' },
  { id: '6A', label: '6A', days: 182, name: 'Son 6 ay' },
  { id: '1Y', label: '1Y', days: 365, name: 'Son 1 yıl' },
  { id: 'all', label: 'Tümü', days: null, name: 'Tüm kayıtlar' },
];

export interface TrendPoint {
  /** Günlük görünümde gün, haftalık görünümde haftanın Pazartesi'si */
  date: ISODate;
  /** Haftalık görünümde haftanın son günü (aralıkla sınırlı) */
  end: ISODate;
  scale: number | null;
  trend: number | null;
  implied: number | null;
  tags: WeightTag[];
  /** Bu noktadaki tartı sayısı */
  weighIns: number;
}

export interface TrendSeries {
  points: TrendPoint[];
  start: ISODate;
  end: ISODate;
  /** Aralıktaki günlük trend değerlerinin ortalaması */
  average: number | null;
  /** Son trend − ilk trend */
  difference: number | null;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function trendSeries(result: EngineResult, range: RangeId, granularity: Granularity): TrendSeries {
  const first = result.firstWeighInIndex;
  const today = result.today;
  const def = RANGES.find((r) => r.id === range) ?? RANGES[1];
  const days = result.days.slice(first < 0 ? today.index + 1 : first, today.index + 1).filter((d) => d.trend != null);
  const from = def.days == null ? (days[0]?.date ?? today.date) : addDays(today.date, -(def.days - 1));
  const inRange = days.filter((d) => d.date >= from);
  const start = inRange[0]?.date ?? from;
  const trends = inRange.map((d) => d.trend as number);
  const average = mean(trends);
  const difference = trends.length >= 2 ? trends[trends.length - 1] - trends[0] : null;

  let points: TrendPoint[];
  if (granularity === 'daily') {
    points = inRange.map((d) => ({
      date: d.date,
      end: d.date,
      scale: d.scale,
      trend: d.trend,
      implied: d.implied,
      tags: d.tags,
      weighIns: d.scale != null ? 1 : 0,
    }));
  } else {
    const groups = new Map<ISODate, typeof inRange>();
    for (const d of inRange) {
      const w = weekStartOf(d.date);
      const g = groups.get(w);
      if (g) g.push(d);
      else groups.set(w, [d]);
    }
    points = [...groups.entries()].map(([week, g]) => {
      const scales = g.map((d) => d.scale).filter((v): v is number => v != null);
      const implied = g.map((d) => d.implied).filter((v): v is number => v != null);
      return {
        date: week,
        end: g[g.length - 1].date,
        scale: mean(scales),
        trend: mean(g.map((d) => d.trend as number)),
        implied: mean(implied),
        tags: [...new Set(g.flatMap((d) => d.tags))],
        weighIns: scales.length,
      };
    });
  }
  return { points, start, end: today.date, average, difference };
}
