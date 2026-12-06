/**
 * Beslenme günlüğü: her gün girilen protein, yağ ve karbonhidrat, bunların kalorisi ve tahmini açık.
 *
 * Harcama, motorun geriye dönük en iyi TDEE tahminidir (tdeeBest): bir günün harcaması, o günden
 * 21 gün sonraki (daha çok veriyle hesaplanan) adaptif TDEE'dir. Veri geldikçe geçmiş günlerin açığı
 * da netleşir. Açık = harcama − yenen; pozitif değer açık, negatif değer fazla demektir.
 */
import type { DayLog, ISODate, NutritionStatus } from '../types';
import { addDays, diffDays } from './date';
import type { EngineResult } from './engine';

export interface NutritionLogDay {
  date: ISODate;
  status: NutritionStatus;
  calories: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  /** Tahmini harcama, kcal */
  tdee: number | null;
  /** Tahmini açık: harcama − yenen (+ açık, − fazla) */
  deficit: number | null;
  /** Bugün: gün bitmediği için toplamlara katılmaz */
  inProgress: boolean;
}

export interface NutritionTotals {
  /** Kalori girilen (bitmiş) gün */
  days: number;
  /** Aralıktaki toplam gün */
  spanDays: number;
  avgIntake: number;
  avgTdee: number;
  avgDeficit: number;
  totalDeficit: number;
}

export interface NutritionLog {
  /** En yeni gün başta */
  days: NutritionLogDay[];
  last7: NutritionTotals | null;
}

function totals(list: NutritionLogDay[], spanDays: number): NutritionTotals | null {
  const done = list.filter((d) => !d.inProgress && d.calories != null && d.tdee != null && d.deficit != null);
  if (!done.length) return null;
  const sum = (k: 'calories' | 'tdee' | 'deficit') => done.reduce((a, d) => a + (d[k] as number), 0);
  const totalDeficit = sum('deficit');
  return {
    days: done.length,
    spanDays,
    avgIntake: sum('calories') / done.length,
    avgTdee: sum('tdee') / done.length,
    avgDeficit: totalDeficit / done.length,
    totalDeficit,
  };
}

export function buildNutritionLog(logs: Record<ISODate, DayLog>, result: EngineResult, today: ISODate): NutritionLog {
  const dates = Object.keys(logs)
    .filter((d) => d <= today && logs[d].nutrition)
    .sort()
    .reverse();
  const days: NutritionLogDay[] = dates.map((date) => {
    const n = logs[date].nutrition!;
    const eaten = n.status !== 'skipped' && n.calories != null ? n : null;
    const tdee = result.byDate.get(date)?.tdeeBest ?? null;
    const calories = eaten?.calories ?? null;
    return {
      date,
      status: n.status,
      calories,
      protein: eaten?.protein ?? null,
      fat: eaten?.fat ?? null,
      carbs: eaten?.carbs ?? null,
      tdee,
      deficit: calories != null && tdee != null ? tdee - calories : null,
      inProgress: date === today,
    };
  });
  const first = dates.length ? dates[dates.length - 1] : today;
  const span = Math.min(7, Math.max(1, diffDays(first, today)));
  const weekStart = addDays(today, -7);
  return { days, last7: totals(days.filter((d) => d.date >= weekStart), span) };
}

// ── Makrodan kaloriye (günlük giriş) ────────────────────────────────────

export interface MacroInput {
  protein?: number;
  fat?: number;
  carbs?: number;
}

/**
 * Makrolar değişmedikçe korunacak kalori: kayıtlı günün toplamı (ör. MacroFactor'un lif ve etiket
 * farklarını içeren toplamı) ya da "Plana göre doldur" ile gelen hedef.
 */
export interface KcalSource extends MacroInput {
  kcal: number;
  from: 'saved' | 'plan';
}

/** Atwater: 4 × protein + 9 × yağ + 4 × karbonhidrat (hiç makro yoksa null) */
export function caloriesFromMacros(m: MacroInput): number | null {
  if (m.protein == null && m.fat == null && m.carbs == null) return null;
  return Math.round((m.protein ?? 0) * 4 + (m.fat ?? 0) * 9 + (m.carbs ?? 0) * 4);
}

/** Girişin kalorisi: makrolar kaynakla aynıysa kaynağın kalorisi, değilse makrolardan hesaplanan */
export function entryCalories(m: MacroInput, source: KcalSource | null): { calories: number | null; kept: KcalSource | null } {
  const kept = source && source.protein === m.protein && source.fat === m.fat && source.carbs === m.carbs ? source : null;
  return { calories: kept ? kept.kcal : caloriesFromMacros(m), kept };
}
