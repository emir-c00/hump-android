import { describe, expect, it } from 'vitest';
import { DEFAULT_MACROS, completeOnboarding, createInitialState, engineFor, saveDay } from '../state';
import { deriveView } from '../derive';
import {
  FORBES_C,
  RHO_FAT,
  RHO_LEAN,
  bodyFatAnchor,
  bodyFatBand,
  deurenbergBodyFat,
  energyForbesC,
  estimateBodyComp,
  fatBurnedSince,
  fatEnergyShare,
  fatFromDeficits,
  forbesFatMass,
} from '../bodyComp';
import { explainBodyComp } from '../explain';
import { buildSampleState } from '../sample';

/** Kullanıcının MacroFactor dışa aktarımındaki ilk 5 gün (27 Kasım – 1 Aralık 2026) */
function userState() {
  let s = completeOnboarding(
    createInitialState(),
    {
      profile: { sex: 'male', age: 30, heightCm: 192, startWeightKg: 113.1, goalWeightKg: 95, bodyFatPct: 31, activity: 'moderate' },
      goal: { goalType: 'cut', ratePct: 1.15, calorieFloor: 1500 },
      macros: DEFAULT_MACROS,
      checkInDay: 5,
    },
    '2026-11-27',
  );
  s = saveDay(s, '2026-11-27', { weightKg: null });
  const days: [string, number | null, number][] = [
    ['2026-11-27', null, 2252],
    ['2026-11-28', 113.1, 1784],
    ['2026-11-29', 113.3, 2374],
    ['2026-11-30', 112.5, 1681],
    ['2026-12-01', null, 1541],
  ];
  for (const [date, w, kcal] of days) {
    if (w != null) s = saveDay(s, date, { weightKg: w });
    s = saveDay(s, date, { nutrition: { status: 'logged', calories: kcal } });
  }
  return s;
}

describe('enerji yoğunlukları ve Forbes sabiti', () => {
  it('Hall 2008 değerleri: 39,5 ve 7,6 MJ/kg', () => {
    expect(RHO_FAT).toBeCloseTo(9441, 0);
    expect(RHO_LEAN).toBeCloseTo(1816, 0);
    expect(energyForbesC()).toBeCloseTo(2.0, 2);
  });

  it('enerji korunur: yağ ve yağsız dokunun enerjisi toplam açığa eşit', () => {
    const c = fatFromDeficits([1200, 900, -300, 1500, 1100], 35);
    expect(c.fatKg * RHO_FAT + c.leanKg * RHO_LEAN).toBeCloseTo(c.totalKcal, 6);
    expect(c.totalKcal).toBe(4400);
  });

  it('yağ kütlesi azaldıkça açığın yağdan gelen payı küçülür', () => {
    expect(fatEnergyShare(35)).toBeGreaterThan(fatEnergyShare(15));
    expect(fatEnergyShare(35)).toBeCloseTo(0.946, 3);
    expect(fatEnergyShare(35, 0.5)).toBeGreaterThan(fatEnergyShare(35, 1));
  });

  it('Forbes çözümü denklemi sağlar ve küçük değişimde C/(C+F) payını verir', () => {
    const fm = forbesFatMass(113.1, 35.061, 95, 1);
    expect(fm + (113.1 - 35.061) + FORBES_C * Math.log(fm / 35.061)).toBeCloseTo(95, 6);
    // 0,1 kg kayıpta yağsız kütle payı ≈ C / (C + F)
    const small = forbesFatMass(100, 30, 99.9, 1);
    const leanShare = (0.1 - (30 - small)) / 0.1;
    expect(leanShare).toBeCloseTo(FORBES_C / (FORBES_C + 30), 2);
    // Kilo almada da çalışır
    expect(forbesFatMass(80, 12, 85, 1)).toBeGreaterThan(12);
  });
});

describe('kullanıcı örneği: 113,1 kg, %31, hedef 95 kg', () => {
  const s = userState();
  const today = '2026-12-02';
  const view = deriveView(s, today)!;
  const result = engineFor(s, today)!;
  const est = estimateBodyComp(s.profile!, result, view.currentWeight, { type: 'cut', weightKg: 95 });

  it('başlangıç noktası kurulumdaki yağ oranı', () => {
    const a = bodyFatAnchor(s.profile!, result);
    expect(a.source).toBe('profile');
    expect(a.fatKg).toBeCloseTo(35.06, 2);
  });

  it('5 kayıtlı günde ≈6.300 kcal açık → ≈0,63 kg yağ', () => {
    const b = fatBurnedSince(result, est.anchor, '2026-11-27', today);
    expect(b.days).toBe(5);
    expect(b.missingDays).toBe(0);
    expect(b.totalDeficit).toBeGreaterThan(6150);
    expect(b.totalDeficit).toBeLessThan(6450);
    expect(b.fatKg).toBeCloseTo((b.totalDeficit * 0.946) / RHO_FAT, 2);
    expect(b.fatKg).toBeGreaterThan(0.6);
    expect(b.fatKg).toBeLessThan(0.66);
  });

  it('bugün (gün bitmedi) sayılmaz', () => {
    const s2 = saveDay(s, today, { nutrition: { status: 'logged', calories: 400 } });
    const r2 = engineFor(s2, today)!;
    const b2 = fatBurnedSince(r2, est.anchor, '2026-11-27', today);
    expect(b2.days).toBe(5);
  });

  it('hedefte yağ oranı: yalnız diyetle ≈%23, antrenmanla ≈%21', () => {
    expect(est.goal!.high.bodyFatPct).toBeCloseTo(23.0, 1);
    expect(est.goal!.low.bodyFatPct).toBeCloseTo(21.0, 1);
    expect(est.currentBand.id).toBe('obese');
    expect(est.goalBand!.id).toBe('average');
    expect(est.goalBand!.summary).toMatch(/kas hatları/);
  });

  it('hesap dökümü satırları ve kaynaklar', () => {
    const b = fatBurnedSince(result, est.anchor, '2026-11-27', today);
    const calc = explainBodyComp({ est, burned: b, anchorDate: '27 Kasım' });
    expect(calc.lines.map((l) => l.label)).toContain('Yakılan yağ');
    expect(calc.sources).toEqual(['hall2008', 'forbes', 'ballor', 'ace']);
  });
});

describe('yağ oranı sınıfları (ACE)', () => {
  it('erkek ve kadın sınırları, yuvarlanmış değerle', () => {
    expect(bodyFatBand('male', 24.4).id).toBe('average');
    expect(bodyFatBand('male', 24.6).id).toBe('obese');
    expect(bodyFatBand('male', 15).id).toBe('fitness');
    expect(bodyFatBand('male', 9).id).toBe('athletes');
    expect(bodyFatBand('male', 4).belowHealthy).toBe(true);
    expect(bodyFatBand('female', 31.4).id).toBe('average');
    expect(bodyFatBand('female', 32).id).toBe('obese');
    expect(bodyFatBand('female', 22).id).toBe('fitness');
    expect(bodyFatBand('female', 12).id).toBe('essential');
  });

  it('yağ oranı yoksa BMI’den kaba tahmin (Deurenberg 1991)', () => {
    expect(deurenbergBodyFat('male', 30, 113.1, 192)).toBeCloseTo(27.5, 1);
    expect(deurenbergBodyFat('female', 30, 70, 165)).toBeCloseTo(1.2 * (70 / 1.65 ** 2) + 6.9 - 5.4, 6);
  });
});

describe('örnek veri', () => {
  it('son ölçüm (elle %30,6) başlangıç noktası olur, hedef aralığı makul', () => {
    const today = '2026-12-01';
    const s = buildSampleState(today);
    const result = engineFor(s, today)!;
    const view = deriveView(s, today)!;
    const est = estimateBodyComp(s.profile!, result, view.currentWeight, { type: 'cut', weightKg: 95 });
    expect(['manual', 'navy']).toContain(est.anchor.source);
    expect(est.goal!.low.bodyFatPct).toBeLessThan(est.goal!.high.bodyFatPct);
    expect(est.goal!.high.bodyFatPct).toBeLessThan(est.current.bodyFatPct);
    const b = fatBurnedSince(result, est.anchor, view.goal!.startDate, today);
    expect(b.fatKg).toBeGreaterThan(0);
    // Programın başından: "eksik say" günü toplamın dışında kalır
    const all = fatBurnedSince(result, est.anchor, s.profile!.startDate, today);
    expect(all.missingDays).toBe(1);
    expect(all.estimatedDays).toBe(1);
    expect(all.days).toBe(28);
  });
});
