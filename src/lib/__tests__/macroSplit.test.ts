import { describe, expect, it } from 'vitest';
import type { MacroSettings } from '../../types';
import { CARB_FAT_PRESETS, clampCarbShare, computeMacros, fatCheck, presetFor } from '../targets';
import { buildSampleState } from '../sample';
import { applyMacros, engineFor } from '../state';
import { deriveView } from '../derive';
import { possessiveSuffix } from '../format';
import { blockHeights } from '../../components/strategy/blockHeights';

const today = '2026-12-01';
const base: MacroSettings = {
  proteinMode: 'perKg',
  proteinPerKg: 1.7,
  proteinRef: 'current',
  proteinFixedG: 160,
  carbSharePct: 50,
  cycling: { enabled: false, highDays: [], boostPct: 10 },
};

describe('karb / yağ dağılımı', () => {
  it('ön ayarlar: dengeli 50/50, düşük yağ 70/30, düşük karb 30/70, ketojenik 10/90', () => {
    expect(CARB_FAT_PRESETS.map((p) => [p.id, p.carbPct])).toEqual([
      ['balanced', 50],
      ['lowFat', 70],
      ['lowCarb', 30],
      ['keto', 10],
    ]);
    expect(presetFor(70)?.id).toBe('lowFat');
    expect(presetFor(65)).toBeNull();
    expect(clampCarbShare(0)).toBe(5);
    expect(clampCarbShare(99)).toBe(95);
  });

  it('protein önce düşülür, kalan kalori oranla karb (4) ve yağa (9) bölünür', () => {
    // 1.760 kcal, 1,7 g/kg × 113,3 kg = 193 g protein (772 kcal) → kalan 988 kcal
    const bal = computeMacros(1760, base, 113.3);
    expect(bal.protein).toBe(193);
    expect(bal.carbs).toBe(Math.round((988.4 * 0.5) / 4));
    expect(bal.fat).toBe(Math.round((988.4 * 0.5) / 9));
    const keto = computeMacros(1760, { ...base, carbSharePct: 10 }, 113.3);
    expect(keto.protein).toBe(193);
    expect(keto.carbs).toBe(25);
    expect(keto.fat).toBe(99);
    const custom = computeMacros(1760, { ...base, carbSharePct: 65 }, 113.3);
    expect(custom.carbs * 4 + custom.fat * 9).toBeGreaterThan(985);
    expect(custom.carbs * 4 + custom.fat * 9).toBeLessThan(992);
  });

  it('yağ uyarısı: 0,5 g/kg altı ya da kalorinin %15’i altı', () => {
    expect(fatCheck(30, 1760, 113.3)).toMatchObject({ lowPerKg: true, lowPct: false, low: true });
    expect(fatCheck(28, 1760, 50)).toMatchObject({ lowPerKg: false, lowPct: true, low: true });
    expect(fatCheck(60, 1760, 113.3).low).toBe(false);
    expect(fatCheck(30, 1760, null)).toMatchObject({ gPerKg: null, lowPerKg: false });
  });

  it('kalori döngüsünde protein her gün aynı, her günün kalan kalorisi aynı oranla bölünür', () => {
    const sample = buildSampleState(today);
    for (const carbSharePct of [70, 30, 10]) {
      const s = applyMacros(sample, { ...sample.macros, carbSharePct }, today);
      const week = deriveView(s, today)!.week!;
      const future = week.days.filter((d) => d.date >= today);
      expect(future.length).toBeGreaterThan(0);
      const proteins = new Set(future.map((d) => d.protein));
      expect(proteins.size).toBe(1);
      for (const d of future) {
        const ck = d.carbs * 4;
        const fk = d.fat * 9;
        // grama yuvarlama nedeniyle ±1 puan tolerans
        expect(Math.abs((ck / (ck + fk)) * 100 - carbSharePct)).toBeLessThan(1.5);
      }
      const highs = future.filter((d) => d.kind === 'high');
      const normals = future.filter((d) => d.kind !== 'high');
      if (highs.length && normals.length) {
        expect(highs[0].carbs).toBeGreaterThanOrEqual(normals[0].carbs);
        expect(highs[0].fat).toBeGreaterThanOrEqual(normals[0].fat);
      }
    }
  });

  it('makro değişikliği motoru yeniden çalıştırmaz (kaydırıcı sürüklerken hız)', () => {
    const sample = buildSampleState(today);
    const a = engineFor(sample, today);
    const b = engineFor(applyMacros(sample, { ...sample.macros, carbSharePct: 33 }, today), today);
    expect(b).toBe(a);
  });
});

describe('sütun blokları', () => {
  it('küçük blok etiket için en az min yüksekliğe büyür, toplam korunur', () => {
    const h = blockHeights([772, 891, 99], 160, 16);
    expect(h[2]).toBe(16);
    expect(h.reduce((a, b) => a + b, 0)).toBeCloseTo(160, 6);
    expect(h[1] / h[0]).toBeCloseTo(891 / 772, 6);
  });
  it('küçük blok yoksa düz orantı; sütun çok kısaysa da düz orantı', () => {
    expect(blockHeights([1, 1, 2], 100, 16)).toEqual([25, 25, 50]);
    expect(blockHeights([10, 1, 1], 30, 16)).toEqual([25, 2.5, 2.5]);
  });
});

describe('Türkçe yüzde eki', () => {
  it.each([
    ['%21', 'i'],
    ['%20', 'si'],
    ['%0,76', 'sı'],
    ['%15', 'i'],
    ['%10', 'u'],
    ['%30', 'u'],
    ['%40', 'ı'],
    ['%6', 'sı'],
    ['%9', 'u'],
    ['%3', 'ü'],
    ['%100', 'ü'],
    ['%1,15', 'i'],
  ])('%s → %s', (text, suffix) => {
    expect(possessiveSuffix(text)).toBe(suffix);
  });
});
