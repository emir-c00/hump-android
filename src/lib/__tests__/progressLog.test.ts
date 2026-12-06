import { describe, expect, it } from 'vitest';
import { buildSampleState } from '../sample';
import { addPhotos, engineFor, normalizeState, photoIds, removePhoto, saveDay, setPhotoPose, nextPose } from '../state';
import { baselineFor, compareStats, photoTimeline, progressLog } from '../progressLog';
import { importCSV, stateToCSV } from '../io';
import { deriveView } from '../derive';

const today = '2026-12-01';
const sample = buildSampleState(today);
const result = engineFor(sample, today)!;

describe('ilerleme günlüğü', () => {
  it('her tartı, ölçü ve fotoğraf günü günlükte; yeniden eskiye', () => {
    const entries = progressLog(sample, result).flatMap((m) => m.entries);
    const expected = Object.values(sample.logs).filter((l) => l.weightKg != null || l.measurements || l.photos?.length).length;
    expect(entries).toHaveLength(expected);
    for (let i = 1; i < entries.length; i++) expect(entries[i - 1].date > entries[i].date).toBe(true);
  });

  it('fotoğraflı ama ölçüsüz gün en son ölçüyle eşlenir', () => {
    const photoDays = progressLog(sample, result, 'photos').flatMap((m) => m.entries);
    expect(photoDays.length).toBe(4);
    const noMeasure = photoDays.find((e) => !e.measurements)!;
    expect(noMeasure).toBeTruthy();
    expect(noMeasure.matched.bodyFat).not.toBeNull();
    expect(noMeasure.matched.bodyFat!.date < noMeasure.date).toBe(true);
    expect(noMeasure.matched.waist!.date).toBe(noMeasure.matched.bodyFat!.date);
    expect(noMeasure.trend).not.toBeNull();
  });

  it('elle girilen yağ oranı mezura tahmininin yerine geçer', () => {
    const manual = progressLog(sample, result, 'measurements')
      .flatMap((m) => m.entries)
      .find((e) => e.measurements?.bodyFatPct != null)!;
    expect(manual.bodyFat).toEqual({ value: 30.6, source: 'manual' });
    const other = progressLog(sample, result, 'measurements')
      .flatMap((m) => m.entries)
      .find((e) => e.measurements?.bodyFatPct == null)!;
    expect(other.bodyFat?.source).toBe('navy');
  });

  it('fotoğraf zaman çizelgesi ve önce/sonra karşılaştırma', () => {
    const items = photoTimeline(sample, result);
    expect(items).toHaveLength(8);
    const last = items[items.length - 1];
    const base = baselineFor(items, last)!;
    expect(base.ref.pose).toBe(last.ref.pose);
    expect(base.date < last.date).toBe(true);
    const diff = compareStats(base.stats, last.stats);
    expect(diff.days).toBe(28);
    expect(diff.trend!).toBeLessThan(0);
    expect(diff.waist!).toBeLessThan(0);
  });
});

describe('fotoğraf kayıtları', () => {
  it('ekle, poz değiştir, sil; yalnız fotoğraflı gün de kayıt sayılır', () => {
    const date = '2026-11-30';
    let s = addPhotos(sample, '2026-11-09', [{ id: 'ph-a', pose: 'front', addedAt: 1 }]);
    expect(s.logs['2026-11-09'].photos?.map((p) => p.id)).toContain('ph-a');
    s = setPhotoPose(s, '2026-11-09', 'ph-a', 'back');
    expect(s.logs['2026-11-09'].photos?.find((p) => p.id === 'ph-a')?.pose).toBe('back');
    s = removePhoto(s, '2026-11-09', 'ph-a');
    expect(photoIds(s).has('ph-a')).toBe(false);
    // tartısız, kalorisiz gün: yalnızca fotoğraf
    const empty = '2026-10-01';
    let t = addPhotos(sample, empty, [{ id: 'ph-b', pose: 'side', addedAt: 2 }]);
    expect(t.logs[empty]).toBeTruthy();
    t = saveDay(t, empty, { weightKg: null });
    expect(t.logs[empty]?.photos?.length).toBe(1);
    t = removePhoto(t, empty, 'ph-b');
    expect(t.logs[empty]).toBeUndefined();
    expect(nextPose(undefined)).toBe('front');
    expect(nextPose(sample.logs[date]?.photos)).toBe('back');
    expect(nextPose([{ id: 'x', pose: 'front', addedAt: 0 }])).toBe('side');
  });

  it('yedekten geri yüklemede fotoğraf ve elle yağ oranı korunur, bozuk kayıtlar atılır', () => {
    const raw = JSON.parse(JSON.stringify(sample));
    raw.logs['2026-11-20'] = {
      date: '2026-11-20',
      photos: [{ id: 'ph-ok', pose: 'front', addedAt: 5 }, { id: '', pose: 'front' }, { id: 'ph-x', pose: 'tilted' }],
      measurements: { bodyFatPct: 150 },
    };
    const s = normalizeState(raw);
    const ids = photoIds(s);
    expect(ids.has('ph-ok') && ids.has('ph-x') && !ids.has('')).toBe(true);
    expect(ids.size).toBe(photoIds(sample).size + 2);
    expect(s.logs['2026-11-20'].photos?.find((p) => p.id === 'ph-x')?.pose).toBe('other');
    expect(s.logs['2026-11-20'].measurements).toBeUndefined();
    const manualDay = Object.values(s.logs).find((l) => l.measurements?.bodyFatPct != null);
    expect(manualDay?.measurements?.bodyFatPct).toBe(30.6);
  });

  it('CSV: elle yağ oranı yazılır ve geri okunur, fotoğraf sayısı dışa aktarılır', () => {
    const view = deriveView(sample, today)!;
    const csv = stateToCSV(sample, view.result, view.targetFor);
    const header = csv.split('\n')[0].split(',');
    expect(header).toContain('yag_orani_pct');
    expect(header).toContain('foto_sayisi');
    const blank = { ...sample, logs: {} };
    const res = importCSV(blank, csv);
    const manual = Object.values(res.state.logs).find((l) => l.measurements?.bodyFatPct != null);
    expect(manual?.measurements?.bodyFatPct).toBe(30.6);
    // hesaplanan yağ oranı elle değer olarak geri gelmez
    expect(Object.values(res.state.logs).filter((l) => l.measurements?.bodyFatPct != null)).toHaveLength(1);
  });
});
