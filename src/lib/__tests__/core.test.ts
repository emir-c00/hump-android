import { describe, expect, it } from 'vitest';
import { runEngine, confidenceFrom } from '../engine';
import { addDays, diffDays, weekday } from '../date';
import { bmrKatch, bmrMifflin, formulaTdee, navyBodyFat } from '../formulas';
import { computeCalorieTarget, computeMacros, cycleCalories, rateZone } from '../targets';
import { plannedEta } from '../analytics';
import {
  completeOnboarding,
  createInitialState,
  nextCheckInDate,
  performCheckIn,
  runMaintenance,
  saveDay,
  startDietBreak,
  DEFAULT_MACROS,
} from '../state';
import { buildSampleState } from '../sample';
import { deriveView } from '../derive';
import { importCSV, stateToCSV, parseBackupJSON, stateToJSON } from '../io';
import { parseDecimal, parseKcal } from '../format';
import type { DayLog, Profile } from '../../types';

const START = '2026-03-02';
const profile: Profile = {
  sex: 'female', age: 30, heightCm: 168, startWeightKg: 80, goalWeightKg: 70,
  bodyFatPct: null, activity: 'light', startDate: START,
};

describe('formüller', () => {
  it('Mifflin-St Jeor ve Katch-McArdle', () => {
    expect(bmrMifflin('male', 80, 180, 30)).toBeCloseTo(1780, 0);
    expect(bmrMifflin('female', 60, 165, 25)).toBeCloseTo(1345.25, 1);
    expect(bmrKatch(80, 20)).toBeCloseTo(370 + 21.6 * 64, 5);
    expect(formulaTdee({ ...profile, bodyFatPct: 30 }, 80)).toBeCloseTo((370 + 21.6 * 56) * 1.375, 5);
  });
  it('US Navy yağ oranı makul aralıkta', () => {
    const male = navyBodyFat('male', 180, 100, 40);
    expect(male).toBeGreaterThan(24);
    expect(male).toBeLessThan(27);
    expect(navyBodyFat('female', 165, 80, 34, 100)).toBeGreaterThan(25);
    expect(navyBodyFat('female', 165, 80, 34)).toBeNull();
    expect(navyBodyFat('male', 180, 30, 40)).toBeNull();
  });
});

describe('trend kilo (EWMA)', () => {
  it('eksik günlerde ara değer kullanır, son tartıdan sonra sabit kalır', () => {
    const logs: Record<string, DayLog> = {
      [START]: { date: START, weightKg: 80 },
      [addDays(START, 2)]: { date: addDays(START, 2), weightKg: 79 },
    };
    const r = runEngine({ profile, logs, alpha: 0.1, asOf: addDays(START, 5) });
    // gün 1 girdisi ara değer 79,5 → 80 + 0,1·(79,5 − 80) = 79,95
    expect(r.days[1].trend).toBeCloseTo(79.95, 6);
    expect(r.days[2].trend).toBeCloseTo(79.95 + 0.1 * (79 - 79.95), 6);
    expect(r.days[5].trend).toBeCloseTo(r.days[2].trend as number, 9);
  });
  it('sabit kiloda trend sabittir', () => {
    const logs: Record<string, DayLog> = {};
    for (let d = 0; d < 20; d += 2) logs[addDays(START, d)] = { date: addDays(START, d), weightKg: 80 };
    const r = runEngine({ profile, logs, alpha: 0.1, asOf: addDays(START, 19) });
    expect(r.today.trend).toBeCloseTo(80, 9);
  });
});

describe('adaptif TDEE ve güven skoru', () => {
  it('ilk 14 gün formül kullanır', () => {
    const logs: Record<string, DayLog> = {};
    for (let d = 0; d < 10; d++) logs[addDays(START, d)] = { date: addDays(START, d), weightKg: 80, nutrition: { status: 'logged', calories: 1800 } };
    const r = runEngine({ profile, logs, alpha: 0.1, asOf: addDays(START, 9) });
    expect(r.today.phase).toBe('calibrating');
    expect(r.today.tdee).toBeCloseTo(formulaTdee(profile, 80), 6);
    expect(r.calibrationDaysLeft).toBe(5);
  });
  it('gürültüsüz veride gerçek TDEE’ye yakınsar', () => {
    const trueTdee = 1900;
    const logs: Record<string, DayLog> = {};
    let w = 80;
    for (let d = 0; d < 56; d++) {
      const date = addDays(START, d);
      logs[date] = { date, weightKg: Math.round(w * 100) / 100, nutrition: { status: 'logged', calories: 1450 } };
      w += (1450 - trueTdee) / 7700;
    }
    const r = runEngine({ profile, logs, alpha: 0.1, asOf: addDays(START, 55), options: { weightScaling: false } });
    expect(Math.abs(r.today.tdee - trueTdee)).toBeLessThan(40);
    // tahmini gerçek kilo gerçeğe yakın
    expect(Math.abs((r.today.implied as number) - w + (1450 - trueTdee) / 7700)).toBeLessThan(0.35);
  });
  it('veri yetersizse güncelleme duraklar', () => {
    const logs: Record<string, DayLog> = {};
    for (let d = 0; d < 21; d++) logs[addDays(START, d)] = { date: addDays(START, d), weightKg: 80 - d * 0.05, nutrition: { status: 'logged', calories: 1500 } };
    // son 14 gün yalnızca 2 tartı ve az kalori kaydı
    for (let d = 21; d < 35; d++) logs[addDays(START, d)] = { date: addDays(START, d), weightKg: d % 7 === 0 ? 79 : undefined };
    const r = runEngine({ profile, logs, alpha: 0.1, asOf: addDays(START, 34) });
    expect(r.today.confidence.level).toBe('low');
    expect(r.today.phase).toBe('paused');
    expect(r.today.tdee).toBeCloseTo(r.days[r.today.index - 1].tdee * (r.today.tdeeFormula / r.days[r.today.index - 1].tdeeFormula), 6);
  });
  it('güven seviyeleri eşikleri', () => {
    expect(confidenceFrom(7, 14).level).toBe('high');
    expect(confidenceFrom(6, 12).level).toBe('high');
    expect(confidenceFrom(5, 14).level).toBe('medium');
    expect(confidenceFrom(4, 8).level).toBe('medium');
    expect(confidenceFrom(3, 14).level).toBe('low');
    expect(confidenceFrom(7, 7).level).toBe('low');
  });
  it('eksik sayılan gün 0 kalori sayılmaz', () => {
    const logs: Record<string, DayLog> = {};
    for (let d = 0; d < 30; d++) {
      const date = addDays(START, d);
      logs[date] = { date, weightKg: 80, nutrition: d === 20 ? { status: 'skipped' } : { status: 'logged', calories: 1900 } };
    }
    const r = runEngine({ profile, logs, alpha: 0.1, asOf: addDays(START, 29) });
    const with20 = r.days[21].implied as number;
    const before = r.days[20].implied as number;
    // eksik gün ortalama alımla doldurulur: değişim, diğer günlerle aynı büyüklükte olmalı
    expect(Math.abs(with20 - before)).toBeLessThan(0.05);
  });
});

describe('hedefler, taban ve döngü', () => {
  it('kalori tabanı hedefi sınırlar', () => {
    const t = computeCalorieTarget({ tdee: 1800, goalType: 'cut', ratePct: 1.0, weightKg: 80, floor: 1500 });
    expect(t.target).toBe(1500);
    expect(t.floorActive).toBe(true);
    expect(t.effectiveKgPerWeek).toBeCloseTo((-300 * 7) / 7700, 6);
    const ok = computeCalorieTarget({ tdee: 2600, goalType: 'cut', ratePct: 0.5, weightKg: 80, floor: 1500 });
    expect(ok.floorActive).toBe(false);
    expect(ok.target).toBe(Math.round((2600 - (0.4 * 7700) / 7) / 5) * 5);
  });
  it('döngü haftalık ortalamayı korur ve tabanın altına inmez', () => {
    const c = cycleCalories(2000, { enabled: true, highDays: [3, 6], boostPct: 10 }, 1500);
    // MacroFactor kuralı: normal = 7·2000 / 7,2 ≈ 1944, yüksek = normal × 1,1 ≈ 2139
    expect(c.low).toBe(1945);
    expect(c.high).toBe(2140);
    expect((2 * c.high + 5 * c.low) / 7).toBeCloseTo(2000, -1);
    const f = cycleCalories(1550, { enabled: true, highDays: [3, 6], boostPct: 20 }, 1500);
    expect(f.low).toBeGreaterThanOrEqual(1500);
  });
  it('makrolar kaloriye denk gelir', () => {
    const m = computeMacros(2000, DEFAULT_MACROS, 80);
    expect(m.protein).toBe(144);
    expect(m.protein * 4 + m.carbs * 4 + m.fat * 9).toBeGreaterThan(1985);
    expect(m.protein * 4 + m.carbs * 4 + m.fat * 9).toBeLessThan(2015);
  });
  it('agresiflik bölgeleri', () => {
    expect(rateZone('cut', 0.25)?.id).toBe('slow');
    expect(rateZone('cut', 0.5)?.id).toBe('recommended');
    expect(rateZone('cut', 1.0)?.id).toBe('recommended');
    expect(rateZone('cut', 1.25)?.id).toBe('aggressive');
    expect(rateZone('cut', 1.3)?.id).toBe('veryAggressive');
    expect(rateZone('maintain', 1)).toBeNull();
  });
  it('planlanan hedef tarihi: taban TDEE’nin üstündeyse ulaşılamaz', () => {
    const eta = plannedEta({ profile, goalType: 'cut', ratePct: 1, calorieFloor: 2500, tdee: 2000, currentWeight: 80, today: START, dietBreak: null });
    expect(eta.status).toBe('unreachable');
    const ok = plannedEta({ profile, goalType: 'cut', ratePct: 0.75, calorieFloor: 1200, tdee: 2200, currentWeight: 80, today: START, dietBreak: null });
    expect(ok.status).toBe('ok');
    // %0,75/hafta ile 80 → 70 kg: ~17–20 hafta
    expect((ok.days as number) / 7).toBeGreaterThan(16);
    expect((ok.days as number) / 7).toBeLessThan(21);
  });
});

describe('check-in akışı', () => {
  it('check-in günü kuralı (en az 4 gün sonra)', () => {
    const anchor = '2026-12-01'; // Salı
    expect(weekday(anchor)).toBe(2);
    expect(nextCheckInDate(anchor, 3)).toBe('2026-12-09'); // Çarşamba ertesi gün değil, sonraki hafta
    expect(nextCheckInDate(anchor, 6)).toBe('2026-12-05'); // Cumartesi 4 gün sonra
    expect(nextCheckInDate(anchor, 2)).toBe('2026-12-08');
  });
  it('onboarding → günlük kayıt → check-in planı günceller', () => {
    let s = completeOnboarding(createInitialState(), {
      profile: { sex: 'female', age: 30, heightCm: 168, startWeightKg: 80, goalWeightKg: 70, bodyFatPct: null, activity: 'light' },
      goal: { goalType: 'cut', ratePct: 0.75, calorieFloor: 1300 },
      macros: DEFAULT_MACROS,
      checkInDay: weekday(addDays(START, 7)),
    }, START);
    expect(s.plan).toHaveLength(1);
    for (let d = 1; d < 22; d++) {
      const date = addDays(START, d);
      if (d % 2 === 0) s = saveDay(s, date, { weightKg: 80 - d * 0.08 });
      s = runMaintenance(s, date);
      s = saveDay(s, date, { nutrition: { status: 'logged', calories: 1500 } });
    }
    expect(s.checkIns.length).toBe(3);
    expect(diffDays(s.checkIns[0].date, s.checkIns[1].date)).toBe(7);
    const last = s.checkIns[s.checkIns.length - 1];
    expect(last.tdeeAfter).not.toBe(s.plan[0].tdee);
  });
  it('diyet arası koruma kalorisine geçer ve TDEE geçmişini sıfırlamaz', () => {
    const base = buildSampleState('2026-12-01');
    const before = Object.keys(base.logs).length;
    const s = startDietBreak(base, 2, '2026-12-01');
    const plan = s.plan[s.plan.length - 1];
    expect(plan.goalType).toBe('maintain');
    expect(plan.calories).toBe(Math.max(Math.round(plan.tdee / 5) * 5, plan.calorieFloor));
    expect(Object.keys(s.logs).length).toBe(before);
    // süre bitince otomatik devam
    const later = runMaintenance(s, '2026-12-15');
    expect(later.dietBreak).toBeNull();
    const latest = later.plan[later.plan.length - 1];
    expect(latest.date).toBe('2026-12-15');
    expect(latest.goalType).toBe('cut');
  });
  it('manuel check-in kayıt üretir', () => {
    const s = performCheckIn(buildSampleState('2026-12-01'), '2026-12-01');
    expect(s.checkIns.some((c) => c.date === '2026-12-01')).toBe(true);
  });
});

describe('örnek veri', () => {
  it('30 gün, check-in’ler ve tutarlı metrikler üretir', () => {
    const s = buildSampleState('2026-12-01');
    const dates = Object.keys(s.logs).sort();
    expect(dates[0]).toBe('2026-11-02');
    expect(dates[dates.length - 1]).toBe('2026-12-01');
    expect(s.checkIns.length).toBe(4);
    const v = deriveView(s, '2026-12-01');
    expect(v).not.toBeNull();
    const view = v!;
    expect(view.result.days).toHaveLength(30);
    for (const d of view.result.days) {
      expect(Number.isFinite(d.tdee)).toBe(true);
      expect(d.trend == null || Number.isFinite(d.trend)).toBe(true);
    }
    expect(view.insight).not.toBeNull();
    expect(view.insight!.diff).toBeGreaterThan(0.4);
    expect(view.result.today.phase).toBe('adaptive');
    expect(view.pendingCheckIn).not.toBeNull();
  });
});

describe('içe/dışa aktarma', () => {
  it('JSON yedek geri yüklenir', () => {
    const s = buildSampleState('2026-12-01');
    const back = parseBackupJSON(stateToJSON(s));
    expect(Object.keys(back.logs)).toEqual(Object.keys(s.logs));
    expect(back.plan.length).toBe(s.plan.length);
  });
  it('CSV dışa aktarılan veri yeniden içe aktarılabilir', () => {
    const s = buildSampleState('2026-12-01');
    const csv = stateToCSV(s, null);
    const empty = { ...createInitialState(), profile: s.profile };
    const { state, imported } = importCSV(empty, csv);
    expect(imported).toBe(Object.keys(s.logs).length);
    expect(state.logs['2026-11-02'].weightKg).toBe(s.logs['2026-11-02'].weightKg);
    const tagged = Object.values(s.logs).find((l) => l.tags?.length)!;
    expect(state.logs[tagged.date].tags).toEqual(tagged.tags);
    const skipped = Object.values(s.logs).find((l) => l.nutrition?.status === 'skipped')!;
    expect(state.logs[skipped.date].nutrition?.status).toBe('skipped');
  });
  it('sayı girdileri', () => {
    expect(parseDecimal('112,4')).toBe(112.4);
    expect(parseDecimal('112.4')).toBe(112.4);
    expect(parseKcal('2.215')).toBe(2215);
    expect(parseKcal('2215')).toBe(2215);
    expect(parseKcal('')).toBeUndefined();
  });
});
