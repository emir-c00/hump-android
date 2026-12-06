import { describe, expect, it } from 'vitest';
import { buildSampleState } from '../sample';
import { addPhotos, engineFor, mergeLogs, normalizeLogs, saveDay } from '../state';
import { deriveView } from '../derive';
import { buildNutritionLog, caloriesFromMacros, entryCalories, type KcalSource } from '../nutritionLog';
import { mergeFileToJSON, parseMergeJSON } from '../io';

const today = '2026-12-01';
const sample = buildSampleState(today);

describe('beslenme günlüğü', () => {
  const s = saveDay(sample, today, { nutrition: { status: 'logged', calories: 650, protein: 60, fat: 20, carbs: 57 } });
  const result = engineFor(s, today)!;
  const view = deriveView(s, today)!;
  const log = buildNutritionLog(s.logs, result, today);

  it('makro girilen her gün, yeniden eskiye', () => {
    const expected = Object.values(s.logs).filter((l) => l.nutrition).length;
    expect(log.days).toHaveLength(expected);
    for (let i = 1; i < log.days.length; i++) expect(log.days[i - 1].date > log.days[i].date).toBe(true);
    expect(log.days[0]).toMatchObject({ date: today, protein: 60, fat: 20, carbs: 57, calories: 650 });
  });

  it('açık = o günün en iyi harcama tahmini − yenen', () => {
    for (const d of log.days) {
      if (d.calories == null) {
        expect(d.deficit).toBeNull();
        continue;
      }
      const day = result.byDate.get(d.date)!;
      expect(d.tdee).toBe(day.tdeeBest);
      expect(d.deficit).toBeCloseTo(day.tdeeBest - d.calories, 6);
    }
  });

  it('bugün gün sürüyor sayılır ve toplamlara katılmaz; eksik sayılan gün açıksız', () => {
    expect(log.days[0].inProgress).toBe(true);
    const skipped = log.days.find((d) => d.status === 'skipped')!;
    expect(skipped.deficit).toBeNull();
    const week = log.days.filter((d) => d.date >= '2026-11-24' && d.date < today && d.deficit != null);
    expect(log.last7!.days).toBe(week.length);
    expect(log.last7!.spanDays).toBe(7);
    expect(log.last7!.totalDeficit).toBeCloseTo(
      week.reduce((a, d) => a + (d.deficit as number), 0),
      6,
    );
    // Aynı tanım: ortalama açık = −(enerji dengesi)
    expect(log.last7!.avgDeficit).toBeCloseTo(-view.balance7!.avgDelta, 6);
  });
});

describe('makrodan kalori', () => {
  it('4 × P + 9 × Y + 4 × K; hiç makro yoksa null', () => {
    expect(caloriesFromMacros({ protein: 199, fat: 50, carbs: 66 })).toBe(1510);
    expect(caloriesFromMacros({ protein: 150 })).toBe(600);
    expect(caloriesFromMacros({})).toBeNull();
  });

  it('kayıtlı toplam (MacroFactor) makrolar değişmedikçe korunur, değişince yeniden hesaplanır', () => {
    const saved: KcalSource = { protein: 199, fat: 50, carbs: 66, kcal: 1541, from: 'saved' };
    expect(entryCalories({ protein: 199, fat: 50, carbs: 66 }, saved).calories).toBe(1541);
    expect(entryCalories({ protein: 199, fat: 50, carbs: 70 }, saved)).toEqual({ calories: 1526, kept: null });
  });

  it('yalnız kalorisi olan eski kayıt, makro girilmedikçe aynen kalır', () => {
    const kcalOnly: KcalSource = { kcal: 2100, from: 'saved' };
    expect(entryCalories({}, kcalOnly).calories).toBe(2100);
    expect(entryCalories({ protein: 100 }, kcalOnly).calories).toBe(400);
  });

  it('plandan doldurulunca planın kalorisi kullanılır', () => {
    const plan: KcalSource = { protein: 192, fat: 56, carbs: 108, kcal: 1705, from: 'plan' };
    expect(entryCalories({ protein: 192, fat: 56, carbs: 108 }, plan).calories).toBe(1705);
  });
});

describe('birleştirerek içe aktarma (MacroFactor günlük makroları)', () => {
  const file = {
    app: 'denge',
    kind: 'denge-merge',
    version: 1,
    source: 'MacroFactor',
    logs: {
      '2026-11-30': {
        date: '2026-11-30',
        weightKg: 112.5,
        nutrition: { status: 'logged', calories: 1681, protein: 165, fat: 56, carbs: 113 },
      },
      'yanlis-tarih': { date: 'yanlis-tarih', weightKg: 100 },
    },
  };

  it('ayrıştırır, geçersiz tarihleri eler', () => {
    const m = parseMergeJSON(JSON.stringify(file))!;
    expect(m.source).toBe('MacroFactor');
    expect(Object.keys(m.logs)).toEqual(['2026-11-30']);
    expect(m.summary).toEqual({ days: 1, nutritionDays: 1, weighIns: 1 });
  });

  it('birleştirme dosyası değilse null, boşsa hata', () => {
    expect(parseMergeJSON(JSON.stringify({ app: 'denge', version: 1, logs: {} }))).toBeNull();
    expect(parseMergeJSON('bozuk')).toBeNull();
    expect(() => parseMergeJSON(JSON.stringify({ kind: 'denge-merge', logs: {} }))).toThrow();
  });

  it('yalnızca dosyadaki günler güncellenir; fotoğraflar, ölçüler, diğer günler ve plan korunur', () => {
    const date = '2026-11-30';
    let s = addPhotos(sample, date, [{ id: 'ph-1', pose: 'front', addedAt: 1 }]);
    s = saveDay(s, date, { measurements: { waistCm: 110 } });
    const others = JSON.stringify({ ...s.logs, [date]: undefined });
    const next = mergeLogs(s, parseMergeJSON(JSON.stringify(file))!.logs);
    expect(next.logs[date].nutrition).toEqual({ status: 'logged', calories: 1681, protein: 165, fat: 56, carbs: 113 });
    expect(next.logs[date].weightKg).toBe(112.5);
    expect(next.logs[date].photos).toEqual(s.logs[date].photos);
    expect(next.logs[date].measurements?.waistCm).toBe(110);
    expect(JSON.stringify({ ...next.logs, [date]: undefined })).toBe(others);
    expect(next.plan).toBe(s.plan);
    expect(next.profile).toBe(s.profile);
  });

  it('dışa yazılan dosya geri okunabilir', () => {
    const logs = normalizeLogs(file.logs);
    expect(parseMergeJSON(mergeFileToJSON(logs, 'MacroFactor'))!.logs).toEqual(logs);
  });

  it('eski sürümün yiyecek alanı içe aktarmada yok sayılır', () => {
    const logs = normalizeLogs({ '2026-11-30': { ...file.logs['2026-11-30'], foods: [{ id: 'x', name: 'Raw Oats', calories: 153 }] } });
    expect(Object.keys(logs['2026-11-30'])).not.toContain('foods');
  });
});
