import { describe, expect, it } from 'vitest';
import { energyBreakdown, navyBodyFat } from '../formulas';
import { computeCalorieTarget, computeMacros, cycleCalories, proteinReferenceKg } from '../targets';
import { explainCycling, explainEnergy, explainMacros, explainTarget } from '../explain';
import {
  completeOnboarding,
  createInitialState,
  currentGoalRecord,
  DEFAULT_MACROS,
  programStartDate,
  startNewGoal,
  startNewProgram,
  updateGoal,
} from '../state';

/** Kullanıcı örneği: 192 cm, 113,3 kg, %31 yağ, orta aktif (haftada 3–4 gün) */
const user = { sex: 'male' as const, age: 30, heightCm: 192, bodyFatPct: 31, activity: 'moderate' as const };

describe('açık hesap: kullanıcı örneği', () => {
  it('Katch-McArdle BMR ve standart çarpanla TDEE', () => {
    const b = energyBreakdown(user, 113.3);
    expect(b.method).toBe('katch');
    expect(b.leanMassKg).toBeCloseTo(78.177, 3);
    expect(b.bmr).toBeCloseTo(370 + 21.6 * 78.177, 1); // ≈ 2059
    expect(Math.round(b.tdee)).toBe(3191); // 2058,6 × 1,55
    expect(Math.round(b.mifflin)).toBe(2188);
    const { lines, comparison } = explainEnergy(b, user);
    expect(lines.map((l) => l.result)).toEqual(['78,2 kg', '35,1 kg', '2.059 kcal', '3.191 kcal']);
    expect(comparison?.result).toBe('2.188 kcal');
  });

  it('MacroFactor’un başlangıç değerleriyle tutarlılık', () => {
    // MacroFactor ekranı: 5 gün 1686, 2 gün 1851 kcal → ortalama 1733; hedef hız −1,29 kg/hafta
    const mfAvg = (5 * 1686 + 2 * 1851) / 7;
    const mfImpliedTdee = mfAvg + (1.29 * 7700) / 7;
    const ours = energyBreakdown(user, 113.3).tdee;
    expect(Math.abs(ours - mfImpliedTdee) / mfImpliedTdee).toBeLessThan(0.02); // %2'den az fark
    // MacroFactor'da yüksek gün / normal gün oranı ≈ 1,10 → aynı kural
    expect(1851 / 1686).toBeCloseTo(1.1, 1);
  });

  it('hedef, makro ve döngü dökümü sayılarla tutarlı', () => {
    const tdee = energyBreakdown(user, 113.3).tdee;
    const t = explainTarget({ tdee, tdeeLabel: 'TDEE', goalType: 'cut', ratePct: 1.15, weightKg: 113.3, floor: 1500 });
    const direct = computeCalorieTarget({ tdee, goalType: 'cut', ratePct: 1.15, weightKg: 113.3, floor: 1500 });
    expect(t.target).toBe(direct.target);
    expect(t.target).toBe(1760);
    const macros = { ...DEFAULT_MACROS, proteinPerKg: 1.7, carbSharePct: 46, cycling: { enabled: true, highDays: [3, 6], boostPct: 10 } };
    const m = computeMacros(t.target, macros, 113.3);
    const lines = explainMacros(t.target, macros, 113.3, false);
    expect(lines[0].result.startsWith(`${m.protein} g`)).toBe(true);
    expect(lines[2].result).toBe(`${m.carbs} g`);
    const split = cycleCalories(t.target, macros.cycling, 1500);
    const cyc = explainCycling(t.target, macros.cycling, 1500)!;
    expect(cyc[0].result).toBe(`${split.low.toLocaleString('tr-TR')} kcal`);
    expect(split.high / split.low).toBeCloseTo(1.1, 2);
  });

  it('yağsız kütleye göre protein', () => {
    expect(proteinReferenceKg({ proteinRef: 'lean' }, { goalWeightKg: 95, bodyFatPct: 31 }, 113.3)).toBeCloseTo(78.177, 3);
    expect(proteinReferenceKg({ proteinRef: 'lean' }, { goalWeightKg: 95, bodyFatPct: null }, 113.3)).toBe(113.3);
    expect(proteinReferenceKg({ proteinRef: 'goal' }, { goalWeightKg: 95, bodyFatPct: 31 }, 113.3)).toBe(95);
  });

  it('US Navy: 192 cm, bel 117,6, boyun 44 → ≈%31', () => {
    const bf = navyBodyFat('male', 192, 117.6, 44)!;
    expect(bf).toBeGreaterThan(30);
    expect(bf).toBeLessThan(32);
  });
});

describe('hedef geçmişi ve program', () => {
  const D0 = '2026-11-02';
  const s0 = () =>
    completeOnboarding(
      createInitialState(),
      {
        profile: { ...user, startWeightKg: 113.3, goalWeightKg: 95 },
        goal: { goalType: 'cut', ratePct: 1.0, calorieFloor: 1500 },
        macros: DEFAULT_MACROS,
        checkInDay: 1,
      },
      D0,
    );

  it('hedefi düzenle son kaydı günceller, yeni hedef kayıt açar', () => {
    let s = s0();
    expect(s.goalHistory).toHaveLength(1);
    s = updateGoal(s, { goal: { ratePct: 1.15 } }, '2026-11-05');
    expect(s.goalHistory).toHaveLength(1);
    expect(s.goalHistory[0].ratePct).toBe(1.15);
    expect(s.goalHistory[0].startDate).toBe(D0);
    s = startNewGoal(s, { goalType: 'cut', ratePct: 0.75, goalWeightKg: 92 }, '2026-11-20');
    expect(s.goalHistory).toHaveLength(2);
    expect(currentGoalRecord(s)?.goalWeightKg).toBe(92);
    expect(s.profile?.goalWeightKg).toBe(92);
  });

  it('yeni program başlangıç tarihini değiştirir, aynı gün ayar değişikliği bunu silmez', () => {
    let s = s0();
    expect(programStartDate(s)).toBe(D0);
    s = startNewProgram(s, { ...DEFAULT_MACROS, carbSharePct: 40 }, '2026-11-18');
    expect(programStartDate(s)).toBe('2026-11-18');
    s = updateGoal(s, { goal: { ratePct: 0.9 } }, '2026-11-18');
    expect(programStartDate(s)).toBe('2026-11-18');
  });
});
