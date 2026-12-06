/**
 * Monte Carlo doğrulaması: bilinen "gerçek" TDEE ile sentetik veri üretip motorun
 * tahmin yanlılığını ve gürültüsünü ölçer. Su tutumu AR(1) süreci, tartı ~2 günde bir,
 * günlük kalori ±200 kcal oynak, formül gerçeği 250 kcal fazla tahmin ediyor.
 */
import { describe, expect, it } from 'vitest';
import { runEngine, type EngineOptions } from '../engine';
import { addDays } from '../date';
import { mulberry32, gaussian } from '../rng';
import { formulaBmr, formulaTdee } from '../formulas';
import type { DayLog, Profile } from '../../types';

const START = '2026-01-05';
const profile: Profile = {
  sex: 'male', age: 35, heightCm: 180, startWeightKg: 100, goalWeightKg: 85,
  bodyFatPct: null, activity: 'moderate', startDate: START,
};

interface Scenario {
  days: number;
  intakeFor: (day: number, trueTdee: number) => number;
  weighProb: number;
  formulaOffset: number;
}

function simulate(seed: number, sc: Scenario) {
  const rand = mulberry32(seed);
  const trueT0 = formulaTdee(profile, 100) - sc.formulaOffset;
  let tissue = 100;
  let water = 0;
  const logs: Record<string, DayLog> = {};
  const truth: { tdee: number; weight: number }[] = [];
  for (let d = 0; d < sc.days; d++) {
    const date = addDays(START, d);
    const T = (trueT0 * formulaBmr(profile, tissue)) / formulaBmr(profile, 100);
    truth.push({ tdee: T, weight: tissue });
    water = 0.7 * water + 0.3 * gaussian(rand);
    const log: DayLog = { date };
    if (d === 0 || rand() < sc.weighProb) log.weightKg = Math.round((tissue + water) * 10) / 10;
    const eaten = Math.round(sc.intakeFor(d, T) + 200 * gaussian(rand));
    log.nutrition = { status: 'logged', calories: eaten };
    logs[date] = log;
    tissue += (eaten - T) / 7700;
  }
  return { logs, truth };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};

function errorsAt(sc: Scenario, checkpoints: number[], opts: Partial<EngineOptions> = {}, runs = 120) {
  const tdee: Record<number, number[]> = {};
  const implied: Record<number, number[]> = {};
  for (const c of checkpoints) {
    tdee[c] = [];
    implied[c] = [];
  }
  for (let r = 0; r < runs; r++) {
    const { logs, truth } = simulate(1000 + r, sc);
    const res = runEngine({ profile, logs, alpha: 0.1, asOf: addDays(START, sc.days - 1), options: opts });
    for (const c of checkpoints) {
      tdee[c].push(res.days[c].tdee - truth[c].tdee);
      implied[c].push((res.days[c].implied as number) - truth[c].weight);
    }
  }
  return { tdee, implied };
}

const steadyCut: Scenario = { days: 63, intakeFor: (_d, T) => T - 800, weighProb: 0.5, formulaOffset: 250 };
const withDietBreak: Scenario = {
  days: 84,
  weighProb: 0.5,
  formulaOffset: 250,
  // 35–48. günler arası koruma (diyet arası), sonra açığa dönüş
  intakeFor: (d, T) => (d >= 35 && d < 49 ? T : T - 800),
};

describe('adaptif TDEE — simülasyon', () => {
  it('istikrarlı açıkta 4. haftadan sonra gerçeğe yakınsar', () => {
    const { tdee, implied } = errorsAt(steadyCut, [28, 42, 62]);
    for (const c of [28, 42, 62]) {
      expect(Math.abs(mean(tdee[c]))).toBeLessThan(60);
      expect(sd(tdee[c])).toBeLessThan(130);
      expect(Math.abs(mean(implied[c]))).toBeLessThan(0.2);
    }
  });

  it('diyet arası geçişlerinde sapma sınırlı kalır', () => {
    const cps = [35, 45, 49, 55, 62, 70, 83];
    const { tdee } = errorsAt(withDietBreak, cps);
    for (const c of cps) expect(Math.abs(mean(tdee[c]))).toBeLessThan(80);
  });

  it('gecikme düzeltmesi olmadan (saf EWMA farkı) erken haftalarda belirgin yanlılık oluşur', () => {
    // Bu test, düzeltmenin neden gerekli olduğunu belgeler.
    const corrected = errorsAt(steadyCut, [28], {}, 60).tdee[28];
    const literal = errorsAt(steadyCut, [28], { slopeSpanDays: 0 }, 60).tdee[28];
    expect(Math.abs(mean(literal))).toBeGreaterThan(100);
    expect(Math.abs(mean(corrected))).toBeLessThan(Math.abs(mean(literal)) / 2);
  });
});
