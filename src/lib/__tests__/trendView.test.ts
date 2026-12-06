import { describe, expect, it } from 'vitest';
import { buildSampleState } from '../sample';
import { engineFor } from '../state';
import { trendSeries } from '../trendView';

const today = '2026-12-01';
const state = buildSampleState(today);
const result = engineFor(state, today)!;

describe('takip görünümü', () => {
  it('aralık ortalaması ve farkı trend kilodan', () => {
    const s = trendSeries(result, '1H', 'daily');
    expect(s.points).toHaveLength(7);
    const trends = s.points.map((p) => p.trend as number);
    expect(s.average).toBeCloseTo(trends.reduce((a, b) => a + b, 0) / 7, 6);
    expect(s.difference).toBeCloseTo(trends[6] - trends[0], 6);
  });

  it('haftalık görünüm Pazartesi başlangıçlı haftalara toplar', () => {
    const s = trendSeries(result, 'all', 'weekly');
    for (const p of s.points) expect(new Date(`${p.date}T00:00:00Z`).getUTCDay()).toBe(1);
    const weighIns = s.points.reduce((a, p) => a + p.weighIns, 0);
    expect(weighIns).toBe(result.days.filter((d) => d.scale != null).length);
  });

});
