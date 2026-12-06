/**
 * Haftalık bütçeli kalori döngüsü.
 *
 * Hafta = Pazartesi–Pazar. Haftanın bütçesi, her günün plan ortalamasının toplamıdır (normalde 7 × günlük
 * hedef; check-in hafta ortasına düşerse eski ve yeni ortalamaların toplamı). Yüksek günler (tekrarlayan
 * hafta günleri ya da tek seferlik seçilen tarihler) aynı haftanın normal günlerinin (1 + X) katını alır
 * (MacroFactor kuralı): kalan n gün, h yüksek gün için normal = bütçe / (n + h·X), yüksek = normal × (1 + X).
 * Seçim hafta ortasında değişirse geçmiş günler olduğu gibi kalır; fark kalan günlere yayılır. Yuvarlama
 * artığını haftanın son günü alır. Böylece haftalık toplam, kalori tabanı izin verdiği sürece kcal'si
 * kcal'sine hedefe eşit kalır.
 *
 * Dengeleme alınan kaloriye değil plana göre yapılır (yargısız yaklaşım): bir gün fazla yemek
 * sonraki günlerin hedefini düşürmez.
 */
import type { CycleOverride, ISODate, MacroGrams, PlanEntry } from '../types';
import { addDays, dateRange, weekday } from './date';
import { round5 } from './format';
import { activePlanEntry, computeMacros } from './targets';

export type CycleKind = 'high' | 'normal' | 'flat';

export interface PlannedDay extends MacroGrams {
  date: ISODate;
  calories: number;
  /** high: yüksek gün · normal: döngünün dengelenmiş günü · flat: döngü yok */
  kind: CycleKind;
  /** Planın o günkü ortalama hedefi (dengelemeden önce) */
  average: number;
  /** Haftanın Pazartesi'si ve Pazar'ı */
  blockStart: ISODate;
  blockEnd: ISODate;
  /** Kalori tabanı dengelemeyi sınırladı */
  floorLimited: boolean;
}

export interface PlanContext {
  plan: PlanEntry[];
  overrides: CycleOverride[];
  today: ISODate;
}

/** Tarihin içinde bulunduğu haftanın Pazartesi'si */
export function weekStartOf(date: ISODate): ISODate {
  return addDays(date, -((weekday(date) + 6) % 7));
}

/** asOf gününe kadar bilinen en son seçim (o tarih için); 'auto' ya da seçim yoksa null */
export function overrideFor(overrides: CycleOverride[], date: ISODate, asOf: ISODate): 'high' | 'normal' | null {
  let found: CycleOverride | null = null;
  for (const o of overrides) {
    if (o.date !== date || o.setOn > asOf) continue;
    if (!found || o.setOn >= found.setOn) found = o;
  }
  return found && found.kind !== 'auto' ? found.kind : null;
}

/** Tekrarlayan desen (plan kaydındaki ayar) bu günü yüksek gün yapıyor mu */
export function patternIsHigh(entry: PlanEntry, date: ISODate): boolean {
  const c = entry.macroSettings.cycling;
  return c.enabled && c.highDays.length > 0 && c.highDays.length < 7 && c.highDays.includes(weekday(date));
}

export function isHighDay(entry: PlanEntry, overrides: CycleOverride[], date: ISODate, asOf: ISODate): boolean {
  const o = overrideFor(overrides, date, asOf);
  return o ? o === 'high' : patternIsHigh(entry, date);
}

interface Distribution {
  values: number[];
  highs: boolean[];
  floorLimited: boolean;
}

/** Kalan bütçeyi kalan günlere dağıt: yüksek = normal × (1 + X), toplam = bütçe */
function distribute(days: ISODate[], budget: number, entry: PlanEntry, overrides: CycleOverride[], asOf: ISODate): Distribution {
  const n = days.length;
  const floor = entry.calorieFloor;
  const highs = days.map((d) => isHighDay(entry, overrides, d, asOf));
  const h = highs.filter(Boolean).length;
  const boost = Math.max(0, entry.macroSettings.cycling.boostPct) / 100;
  let normal: number;
  let high: number;
  let floorLimited = false;
  if (h === 0 || h === n || boost === 0) {
    normal = high = budget / n;
  } else {
    normal = budget / (n + h * boost);
    high = normal * (1 + boost);
    if (normal < floor) {
      normal = floor;
      high = (budget - (n - h) * floor) / h;
    }
  }
  if (normal < floor || high < floor) floorLimited = true;
  high = Math.max(high, floor);
  normal = Math.max(normal, floor);
  const values = highs.map((isH) => round5(isH ? high : normal));
  // Yuvarlama artığını haftanın son günü alır → haftalık toplam birebir korunur
  const rest = values.slice(0, -1).reduce((a, b) => a + b, 0);
  const last = Math.round(budget - rest);
  if (last < floor) floorLimited = true;
  values[n - 1] = Math.max(floor, last);
  return { values, highs, floorLimited };
}

function planned(entry: PlanEntry, date: ISODate, calories: number, kind: CycleKind, blockStart: ISODate, floorLimited: boolean): PlannedDay {
  const macros =
    calories === entry.calories ? entry.macros : computeMacros(calories, entry.macroSettings, entry.proteinRefKg);
  return {
    date,
    calories,
    kind,
    average: entry.calories,
    protein: macros.protein,
    carbs: macros.carbs,
    fat: macros.fat,
    blockStart,
    blockEnd: addDays(blockStart, 6),
    floorLimited,
  };
}

/**
 * İlk plan gününden bugünün haftasının sonuna (Pazar) kadar her günün hedefi.
 * Geçmiş her gün, o gün bilinenlerle (o günkü plan kaydı ve o güne kadar yapılmış seçimler) hesaplanır;
 * bugün ve sonrası bugünün bilgisiyle planlanır.
 */
export function buildDailyTargets(ctx: PlanContext): Map<ISODate, PlannedDay> {
  const { plan, overrides, today } = ctx;
  const out = new Map<ISODate, PlannedDay>();
  if (!plan.length || plan[0].date > today) return out;

  let blockStart: ISODate | null = null;
  let carried = 0;
  let blockHadHigh = false;

  for (const d of dateRange(plan[0].date, today)) {
    const week = weekStartOf(d);
    if (week !== blockStart) {
      blockStart = week;
      carried = 0;
      blockHadHigh = false;
    }
    const entry = activePlanEntry(plan, d) as PlanEntry;
    const remaining = dateRange(d, addDays(blockStart, 6));
    const budget = remaining.length * entry.calories + carried;
    const dist = distribute(remaining, budget, entry, overrides, d);
    const anyHigh = blockHadHigh || dist.highs.some(Boolean);
    const kindOf = (isHigh: boolean): CycleKind => (isHigh ? 'high' : anyHigh ? 'normal' : 'flat');

    out.set(d, planned(entry, d, dist.values[0], kindOf(dist.highs[0]), blockStart, dist.floorLimited));
    if (dist.highs[0]) blockHadHigh = true;
    carried += entry.calories - dist.values[0];

    if (d === today) {
      // Haftanın kalan günleri: bugünün planı
      remaining.slice(1).forEach((future, i) => {
        out.set(future, planned(entry, future, dist.values[i + 1], kindOf(dist.highs[i + 1]), blockStart as ISODate, dist.floorLimited));
      });
    }
  }
  return out;
}

export interface WeekPlanDay extends PlannedDay {
  isPast: boolean;
  isToday: boolean;
  /** Tekrarlayan desen bu günü yüksek yapıyor mu (seçim kaldırılınca dönülecek durum) */
  patternHigh: boolean;
  /** Bu gün için tek seferlik seçim var mı */
  overridden: boolean;
}

export interface WeekSlot {
  date: ISODate;
  /** Programdan önceki günler için null */
  day: WeekPlanDay | null;
}

export interface WeekPlan {
  start: ISODate;
  end: ISODate;
  /** Pazartesi'den Pazar'a 7 gün */
  slots: WeekSlot[];
  days: WeekPlanDay[];
  /** Haftalık hedef: günlerin plan ortalamaları toplamı */
  budget: number;
  /** Günlük hedeflerin toplamı (taban devreye girmedikçe bütçeye eşit) */
  total: number;
  boostPct: number;
  floorLimited: boolean;
}

/** Bugünün içinde bulunduğu haftanın (Pazartesi–Pazar) planı */
export function currentWeekPlan(ctx: PlanContext, targets: Map<ISODate, PlannedDay>): WeekPlan | null {
  const entry = activePlanEntry(ctx.plan, ctx.today);
  if (!targets.get(ctx.today) || !entry) return null;
  const start = weekStartOf(ctx.today);
  const end = addDays(start, 6);
  const slots: WeekSlot[] = dateRange(start, end).map((date) => {
    const d = targets.get(date);
    return {
      date,
      day: d
        ? {
            ...d,
            isPast: d.date < ctx.today,
            isToday: d.date === ctx.today,
            patternHigh: patternIsHigh(entry, d.date),
            overridden: overrideFor(ctx.overrides, d.date, ctx.today) !== null,
          }
        : null,
    };
  });
  const days = slots.map((s) => s.day).filter((d): d is WeekPlanDay => d !== null);
  return {
    start,
    end,
    slots,
    days,
    budget: days.reduce((sum, d) => sum + d.average, 0),
    total: days.reduce((sum, d) => sum + d.calories, 0),
    boostPct: entry.macroSettings.cycling.boostPct,
    floorLimited: days.some((d) => d.floorLimited && !d.isPast),
  };
}
