import { describe, expect, it } from 'vitest';
import type { AppState } from '../../types';
import { addDays } from '../date';
import { applyMacros, completeOnboarding, createInitialState, DEFAULT_MACROS, performCheckIn, setCycleDay, startDietBreak } from '../state';
import { buildDailyTargets, currentWeekPlan } from '../weekPlan';

const MON = '2026-11-30'; // Pazartesi

function base(highDays = [3, 6], boostPct = 10): AppState {
  return completeOnboarding(
    createInitialState(),
    {
      profile: { sex: 'male', age: 30, heightCm: 180, startWeightKg: 90, goalWeightKg: 80, bodyFatPct: null, activity: 'moderate' },
      goal: { goalType: 'cut', ratePct: 0.75, calorieFloor: 1500 },
      macros: { ...DEFAULT_MACROS, cycling: { enabled: true, highDays, boostPct } },
      checkInDay: 1,
    },
    MON,
  );
}

function week(s: AppState, asOf: string) {
  const m = buildDailyTargets({ plan: s.plan, overrides: s.cycleOverrides, today: asOf });
  const days = Array.from({ length: 7 }, (_, i) => m.get(addDays(MON, i))!);
  return { days, sum: days.reduce((a, d) => a + d.calories, 0), m };
}

describe('haftalık bütçeli kalori döngüsü', () => {
  it('tekrarlayan döngüde haftalık toplam kcal’si kcal’sine korunur', () => {
    const s = base();
    const avg = s.plan[0].calories;
    const { days, sum } = week(s, addDays(MON, 6));
    expect(sum).toBe(7 * avg);
    expect(days[2].kind).toBe('high'); // Çarşamba
    expect(days[5].kind).toBe('high'); // Cumartesi
    expect(days[0].kind).toBe('normal');
    // MacroFactor kuralı: yüksek gün = normal gün × 1,10
    expect(days[2].calories / days[0].calories).toBeCloseTo(1.1, 2);
  });

  it('hafta ortasında seçilen tek seferlik yüksek gün toplamı bozmaz, geçmiş günler değişmez', () => {
    const s0 = base();
    const avg = s0.plan[0].calories;
    const before = week(s0, addDays(MON, 3)).days;
    // Perşembe günü, Cuma'yı (bir davet için) yüksek gün yap
    const s1 = setCycleDay(s0, addDays(MON, 4), true, addDays(MON, 3));
    const { days, sum } = week(s1, addDays(MON, 6));
    expect(sum).toBe(7 * avg);
    for (let i = 0; i < 3; i++) expect(days[i].calories).toBe(before[i].calories);
    expect(days[4].kind).toBe('high');
    // Cuma yüksek olunca kalan normal günler (Perşembe, Pazar) daha da azalır
    expect(days[3].calories).toBeLessThan(before[3].calories);
  });

  it('yüksek gün seçimi kaldırılırsa fark kalan günlere geri dağılır', () => {
    const s0 = base();
    const avg = s0.plan[0].calories;
    // Salı günü Cumartesi'yi normal yap
    const s1 = setCycleDay(s0, addDays(MON, 5), false, addDays(MON, 1));
    const { days, sum } = week(s1, addDays(MON, 6));
    expect(sum).toBe(7 * avg);
    expect(days[5].kind).toBe('normal');
  });

  it('tekrarlayan desen hafta ortasında değişse de toplam korunur', () => {
    const s0 = base();
    const avg = s0.plan[0].calories;
    const s1 = applyMacros(s0, { ...s0.macros, cycling: { enabled: true, highDays: [5, 0], boostPct: 15 } }, addDays(MON, 3));
    const { sum } = week(s1, addDays(MON, 6));
    expect(sum).toBe(7 * avg);
  });

  it('diyet arası hafta ortasında başlarsa toplam, günlük ortalamaların toplamına eşit kalır', () => {
    const s0 = base();
    const cut = s0.plan[0].calories;
    const s1 = startDietBreak(s0, 1, addDays(MON, 3));
    const maint = s1.plan[s1.plan.length - 1].calories;
    expect(maint).toBeGreaterThan(cut);
    const { sum } = week(s1, addDays(MON, 6));
    expect(sum).toBe(3 * cut + 4 * maint);
  });

  it('hafta ortasındaki check-in yeni ortalamayı haftanın kalanına uygular, haftalık toplam korunur', () => {
    const s0 = base();
    const oldAvg = s0.plan[0].calories;
    const s1 = performCheckIn(s0, addDays(MON, 4)); // Cuma günü elle check-in
    const newAvg = s1.plan[s1.plan.length - 1].calories;
    const w1 = week(s1, addDays(MON, 6));
    expect(w1.days[4].blockStart).toBe(MON); // hafta Pazartesi'den başlamaya devam eder
    expect(w1.sum).toBe(4 * oldAvg + 3 * newAvg);
    // Sonraki hafta tamamen yeni ortalamayla
    const m2 = buildDailyTargets({ plan: s1.plan, overrides: s1.cycleOverrides, today: addDays(MON, 13) });
    let sum2 = 0;
    for (let i = 7; i <= 13; i++) sum2 += m2.get(addDays(MON, i))!.calories;
    expect(sum2).toBe(7 * newAvg);
  });

  it('program hafta ortasında başlarsa ilk hafta kısa sayılır', () => {
    const wed = addDays(MON, 2);
    const s0 = completeOnboarding(
      createInitialState(),
      {
        profile: { sex: 'male', age: 30, heightCm: 180, startWeightKg: 90, goalWeightKg: 80, bodyFatPct: null, activity: 'moderate' },
        goal: { goalType: 'cut', ratePct: 0.75, calorieFloor: 1500 },
        macros: { ...DEFAULT_MACROS, cycling: { enabled: true, highDays: [3, 6], boostPct: 10 } },
        checkInDay: 1,
      },
      wed,
    );
    const ctx = { plan: s0.plan, overrides: s0.cycleOverrides, today: wed };
    const plan = currentWeekPlan(ctx, buildDailyTargets(ctx))!;
    expect(plan.slots).toHaveLength(7);
    expect(plan.slots[0].day).toBeNull();
    expect(plan.slots[1].day).toBeNull();
    expect(plan.days).toHaveLength(5);
    expect(plan.total).toBe(5 * s0.plan[0].calories);
  });

  it('kalori tabanının altına hiçbir gün inmez', () => {
    const s0 = completeOnboarding(
      createInitialState(),
      {
        profile: { sex: 'female', age: 30, heightCm: 160, startWeightKg: 60, goalWeightKg: 55, bodyFatPct: null, activity: 'sedentary' },
        goal: { goalType: 'cut', ratePct: 1.0, calorieFloor: 1300 },
        macros: { ...DEFAULT_MACROS, cycling: { enabled: true, highDays: [3, 5, 6], boostPct: 25 } },
        checkInDay: 1,
      },
      MON,
    );
    const { days } = week(s0, addDays(MON, 6));
    for (const d of days) expect(d.calories).toBeGreaterThanOrEqual(1300);
  });

  it('haftalık plan özeti bütçe ile toplamı eşit gösterir', () => {
    const s0 = setCycleDay(base(), addDays(MON, 4), true, addDays(MON, 1));
    const ctx = { plan: s0.plan, overrides: s0.cycleOverrides, today: addDays(MON, 1) };
    const plan = currentWeekPlan(ctx, buildDailyTargets(ctx))!;
    expect(plan.days).toHaveLength(7);
    expect(plan.total).toBe(plan.budget);
    expect(plan.days.filter((d) => d.kind === 'high').map((d) => d.date)).toEqual([addDays(MON, 2), addDays(MON, 4), addDays(MON, 5)]);
    expect(plan.days[0].isPast).toBe(true);
    expect(plan.days[1].isToday).toBe(true);
  });

  it('desenle aynı seçim kayıt oluşturmaz', () => {
    const s0 = base();
    const s1 = setCycleDay(s0, addDays(MON, 2), true, MON); // Çarşamba zaten yüksek
    expect(s1.cycleOverrides).toHaveLength(0);
    expect(setCycleDay(s0, addDays(MON, -1), true, MON)).toBe(s0); // geçmiş gün değiştirilemez
  });
});
