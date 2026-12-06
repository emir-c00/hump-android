/**
 * Çekirdek algoritma motoru (saf fonksiyon, React'ten bağımsız).
 *
 * Her gün için hesaplananlar:
 *  1. Ölçülen kilo (tartı) — ham değer
 *  2. Trend kilo (EWMA): Trend_bugün = Trend_dün + α · (Ölçülen − Trend_dün)
 *     Tartı olmayan günlerde iki tartı arası doğrusal ara değer kullanılır; son tartıdan sonra
 *     trend sabit kalır. Böylece eksik günler trendi bozmaz.
 *  3. Adaptif TDEE: ilk 14 gün formül; sonra 14–21 günlük kayan pencerede
 *     TDEE = Ortalama_Alınan_Kalori − (Trend_Kilo_Değişimi · 7700) / Gün_Sayısı
 *     Ham pencere tahmini güven skoruna göre yumuşatılır; düşük güvende güncelleme duraklar.
 *  4. Tahmini gerçek kilo (enerji dengesi):
 *     Tahmini_bugün = Tahmini_dün + (Alınan_Kalori − TDEE) / 7700
 *
 * Gecikme düzeltmesi: α = 0,1 olan EWMA gerçek kilonun ≈ (1−α)/α = 9 gün gerisinden gelir.
 * Bu gecikme diyetin ilk haftalarında ve hız değişimlerinde pencere içi kilo değişimini olduğundan
 * küçük/büyük gösterir. TDEE hesabındaki "trend kilo değişimi" bu yüzden trendin kendi eğimiyle
 * düzeltilmiş trend üzerinden ölçülür: TrendDüz = Trend + ((1−α)/α) · eğim.
 */
import type { ConfidenceLevel, DayLog, ISODate, NutritionStatus, Phase, Profile, WeightTag } from '../types';
import { addDays, diffDays } from './date';
import { KCAL_PER_KG, formulaTdee, navyBodyFat } from './formulas';
import { clamp } from './format';

export const ENGINE_DEFAULTS = {
  /** İlk bu kadar gün başlangıç formülü kullanılır */
  calibrationDays: 14,
  windowMaxDays: 21,
  windowMinDays: 14,
  /** Gecikme düzeltmesinde trend eğimi kaç günlük farktan ölçülsün */
  slopeSpanDays: 7,
  /** Yüksek / orta güvende TDEE'nin ham tahmine günlük yakınsama oranı */
  gainHigh: 0.08,
  gainMedium: 0.04,
  /** TDEE bir günde en fazla bu kadar değişebilir (kcal) */
  maxDailyStepKcal: 100,
  /** Tahmini gerçek kilo için her gün, o günden 21 gün sonraki (daha bilgili) TDEE kullanılır */
  retroLookaheadDays: 21,
  /** Kilo değiştikçe TDEE'yi formülün kiloya duyarlılığıyla ölçekle (pencere/yumuşatma gecikmesini giderir) */
  weightScaling: true,
  /** Son tartının üzerinden bu kadar gün geçtiyse TDEE güncellemesi durur */
  maxWeighGapDays: 7,
  /** Penceredeki en az kalori kaydı */
  minIntakeDaysInWindow: 7,
  /** Adaptif dönemin ilk günlerinde formül önsel bilgisinin ağırlığı (gün); kazanç max(g, 1/(t+warmupPrior)) */
  warmupPrior: 3,
};

export type EngineOptions = typeof ENGINE_DEFAULTS;

export interface Confidence {
  level: ConfidenceLevel;
  /** 0–100; tartı ve kalori verisinden zayıf olanı belirler */
  score: number;
  /** Son 14 gündeki tartı sayısı */
  weighIns: number;
  /** Son 14 gündeki kalori kaydı puanı (tahmini giriş 0,5 sayılır) */
  intakeDays: number;
}

export interface EngineDay {
  date: ISODate;
  index: number;
  scale: number | null;
  tags: WeightTag[];
  trend: number | null;
  trendCorrected: number | null;
  intake: number | null;
  status: NutritionStatus | 'none';
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  /** O sabah itibarıyla geçerli adaptif TDEE */
  tdee: number;
  /** Pencere ham tahmini (yoksa null) */
  tdeeRaw: number | null;
  /** O günkü kiloya göre formül TDEE */
  tdeeFormula: number;
  /** Geriye dönük en iyi TDEE tahmini (enerji dengesi ve tahmini gerçek kilo bunu kullanır) */
  tdeeBest: number;
  implied: number | null;
  confidence: Confidence;
  phase: Phase;
  waistCm: number | null;
  neckCm: number | null;
  hipCm: number | null;
  /** Elle girilen yağ oranı ya da mezuradan US Navy tahmini */
  bodyFat: number | null;
  bodyFatSource: 'manual' | 'navy' | null;
}

export interface EngineResult {
  days: EngineDay[];
  byDate: Map<ISODate, EngineDay>;
  start: ISODate;
  asOf: ISODate;
  alpha: number;
  firstWeighInIndex: number;
  lastWeighInIndex: number;
  /** Kalibrasyon bitene kadar kalan gün (0 = adaptif) */
  calibrationDaysLeft: number;
  today: EngineDay;
}

export interface EngineInput {
  profile: Profile;
  logs: Record<ISODate, DayLog>;
  alpha: number;
  asOf: ISODate;
  options?: Partial<EngineOptions>;
}

export function confidenceFrom(weighIns: number, intakeDays: number): Confidence {
  const score = Math.round(100 * Math.min(Math.min(1, weighIns / 7), Math.min(1, intakeDays / 14)));
  const level: ConfidenceLevel = score >= 85 ? 'high' : score >= 55 ? 'medium' : 'low';
  return { level, score, weighIns, intakeDays };
}

export function runEngine({ profile, logs, alpha: alphaIn, asOf, options }: EngineInput): EngineResult {
  const opt: EngineOptions = { ...ENGINE_DEFAULTS, ...options };
  const alpha = clamp(alphaIn || 0.1, 0.02, 0.5);

  const logDates = Object.keys(logs)
    .filter((d) => d <= asOf)
    .sort();
  let start = profile.startDate <= asOf ? profile.startDate : asOf;
  if (logDates.length && logDates[0] < start) start = logDates[0];
  const n = diffDays(start, asOf) + 1;

  const scale: (number | null)[] = new Array(n).fill(null);
  const tags: WeightTag[][] = Array.from({ length: n }, () => []);
  const intake: (number | null)[] = new Array(n).fill(null);
  const status: (NutritionStatus | 'none')[] = new Array(n).fill('none');
  const macros: { p: number | null; c: number | null; f: number | null }[] = Array.from({ length: n }, () => ({
    p: null,
    c: null,
    f: null,
  }));
  const meas: { w: number | null; n: number | null; h: number | null; bf: number | null }[] = Array.from({ length: n }, () => ({ w: null, n: null, h: null, bf: null }));

  for (const date of logDates) {
    const i = diffDays(start, date);
    if (i < 0 || i >= n) continue;
    const log = logs[date];
    if (log.weightKg != null && Number.isFinite(log.weightKg) && log.weightKg > 0) {
      scale[i] = log.weightKg;
      tags[i] = log.tags ?? [];
    }
    const nut = log.nutrition;
    if (nut) {
      if ((nut.status === 'logged' || nut.status === 'estimated') && nut.calories != null && nut.calories >= 0) {
        status[i] = nut.status;
        intake[i] = nut.calories;
        macros[i] = { p: nut.protein ?? null, c: nut.carbs ?? null, f: nut.fat ?? null };
      } else if (nut.status === 'skipped') {
        status[i] = 'skipped';
      }
    }
    if (log.measurements) {
      meas[i] = {
        w: log.measurements.waistCm ?? null,
        n: log.measurements.neckCm ?? null,
        h: log.measurements.hipCm ?? null,
        bf: log.measurements.bodyFatPct ?? null,
      };
    }
  }

  const weighIdx: number[] = [];
  for (let i = 0; i < n; i++) if (scale[i] != null) weighIdx.push(i);
  const firstW = weighIdx.length ? weighIdx[0] : -1;
  const lastWAll = weighIdx.length ? weighIdx[weighIdx.length - 1] : -1;

  // ── 1) Trend kilo (EWMA) ─────────────────────────────────────────────
  const trend: (number | null)[] = new Array(n).fill(null);
  if (firstW >= 0) {
    const input: (number | null)[] = new Array(n).fill(null);
    for (let w = 0; w < weighIdx.length; w++) {
      const a = weighIdx[w];
      const va = scale[a] as number;
      input[a] = va;
      const b = weighIdx[w + 1];
      if (b !== undefined) {
        const vb = scale[b] as number;
        for (let i = a + 1; i < b; i++) input[i] = va + ((vb - va) * (i - a)) / (b - a);
      }
    }
    trend[firstW] = scale[firstW];
    for (let i = firstW + 1; i < n; i++) {
      const prev = trend[i - 1] as number;
      const y = input[i];
      trend[i] = y == null ? prev : prev + alpha * (y - prev);
    }
  }

  // ── 2) Gecikme düzeltmeli trend (yalnızca TDEE penceresi için) ───────
  const lagFactor = (1 - alpha) / alpha;
  const trendCorr: (number | null)[] = new Array(n).fill(null);
  if (firstW >= 0) {
    for (let i = firstW; i < n; i++) {
      const j = Math.max(firstW, i - opt.slopeSpanDays);
      const slope = i > j ? ((trend[i] as number) - (trend[j] as number)) / (i - j) : 0;
      trendCorr[i] = (trend[i] as number) + lagFactor * slope;
    }
  }

  // ── 3) Formül TDEE (güncel trend kiloya göre) ─────────────────────────
  const formula = new Array<number>(n);
  for (let i = 0; i < n; i++) formula[i] = formulaTdee(profile, trend[i] ?? profile.startWeightKg);

  // Güven skoru için önek toplamları
  const weighPrefix = new Array<number>(n + 1).fill(0);
  const intakePrefix = new Array<number>(n + 1).fill(0);
  for (let i = 0; i < n; i++) {
    weighPrefix[i + 1] = weighPrefix[i] + (scale[i] != null ? 1 : 0);
    intakePrefix[i + 1] = intakePrefix[i] + (status[i] === 'logged' ? 1 : status[i] === 'estimated' ? 0.5 : 0);
  }
  const countWeigh = (a: number, b: number) => (b < a ? 0 : weighPrefix[b + 1] - weighPrefix[Math.max(0, a)]);
  const countIntake = (a: number, b: number) =>
    b < 0 || b < a ? 0 : intakePrefix[b + 1] - intakePrefix[Math.max(0, a)];
  // Sabah itibarıyla: son 14 günün tartıları (bugün dahil) ve son 14 tam günün kalorisi (dün dahil)
  const confidenceAt = (i: number) => confidenceFrom(countWeigh(i - 13, i), countIntake(i - 14, i - 1));

  // ── 4) Adaptif TDEE ──────────────────────────────────────────────────
  const tdee = new Array<number>(n);
  const tdeeRaw: (number | null)[] = new Array(n).fill(null);
  const phase = new Array<Phase>(n);
  const confidence = new Array<Confidence>(n);
  let estimate = formula[0];
  let lastW = -1;
  let adaptiveSteps = 0;
  for (let i = 0; i < n; i++) {
    if (scale[i] != null) lastW = i;
    confidence[i] = confidenceAt(i);
    if (firstW < 0 || i - firstW < opt.calibrationDays) {
      estimate = formula[i];
      phase[i] = 'calibrating';
      tdee[i] = estimate;
      continue;
    }
    // Kilo değişimine bağlı metabolik değişim: tahmin, formülün kiloya oranıyla birlikte kayar
    if (opt.weightScaling && i > 0) estimate *= formula[i] / formula[i - 1];
    let raw: number | null = null;
    if (lastW >= 0 && i - lastW <= opt.maxWeighGapDays) {
      // Pencere son tartı gününde biter: kilo değişimi [L−len, L], kalori [L−len, L−1]
      const L = lastW;
      const len = Math.min(opt.windowMaxDays, L - firstW);
      if (len >= opt.windowMinDays) {
        let sum = 0;
        let count = 0;
        for (let j = L - len; j < L; j++) {
          const v = intake[j];
          if (v != null) {
            sum += v;
            count++;
          }
        }
        if (count >= opt.minIntakeDaysInWindow) {
          const deltaKg = (trendCorr[L] as number) - (trendCorr[L - len] as number);
          raw = sum / count - (deltaKg * KCAL_PER_KG) / len;
          if (opt.weightScaling) {
            // Pencere, penceredeki ortalama kilodaki TDEE'yi ölçer; bugünkü kiloya taşı
            let fSum = 0;
            for (let j = L - len; j < L; j++) fSum += formula[j];
            raw *= formula[i] / (fSum / len);
          }
          raw = clamp(raw, 0.55 * formula[i], 1.6 * formula[i]);
        }
      }
    }
    tdeeRaw[i] = raw;
    const level = confidence[i].level;
    const baseGain = level === 'high' ? opt.gainHigh : level === 'medium' ? opt.gainMedium : 0;
    if (raw != null && baseGain > 0) {
      // İlk adaptif günlerde formül zayıf bir önsel bilgi gibi davranır: kazanç 1/(t+önsel) ile başlar
      const gain = opt.warmupPrior > 0 ? Math.max(baseGain, 1 / (adaptiveSteps + opt.warmupPrior)) : baseGain;
      estimate += clamp(gain * (raw - estimate), -opt.maxDailyStepKcal, opt.maxDailyStepKcal);
      adaptiveSteps++;
      phase[i] = 'adaptive';
    } else {
      phase[i] = 'paused';
    }
    tdee[i] = estimate;
  }

  // ── 5) Geriye dönük en iyi TDEE ──────────────────────────────────────
  const tdeeBest = new Array<number>(n);
  for (let i = 0; i < n; i++) tdeeBest[i] = tdee[Math.min(n - 1, i + opt.retroLookaheadDays)];

  // ── 6) Tahmini gerçek kilo (enerji dengesi) ──────────────────────────
  // Sabah tartısıyla hizalı: i. günün değeri, i−1. günün kalorisini içerir.
  // Kaydı olmayan / eksik sayılan günler 0 kalori sayılmaz; son 14 günün kayıtlı ortalaması kullanılır.
  const implied: (number | null)[] = new Array(n).fill(null);
  if (firstW >= 0) {
    implied[firstW] = scale[firstW];
    for (let i = firstW + 1; i < n; i++) {
      const j = i - 1;
      let eaten = intake[j];
      if (eaten == null) {
        let sum = 0;
        let count = 0;
        for (let k = Math.max(0, j - 13); k <= j; k++) {
          const v = intake[k];
          if (v != null) {
            sum += v;
            count++;
          }
        }
        eaten = count ? sum / count : tdeeBest[j];
      }
      implied[i] = (implied[i - 1] as number) + (eaten - tdeeBest[j]) / KCAL_PER_KG;
    }
  }

  // ── 7) Gün kayıtlarını birleştir ─────────────────────────────────────
  const days: EngineDay[] = new Array(n);
  const byDate = new Map<ISODate, EngineDay>();
  for (let i = 0; i < n; i++) {
    const date = addDays(start, i);
    const m = meas[i];
    const navy = navyBodyFat(profile.sex, profile.heightCm, m.w ?? undefined, m.n ?? undefined, m.h ?? undefined);
    const day: EngineDay = {
      date,
      index: i,
      scale: scale[i],
      tags: tags[i],
      trend: trend[i],
      trendCorrected: trendCorr[i],
      intake: intake[i],
      status: status[i],
      protein: macros[i].p,
      carbs: macros[i].c,
      fat: macros[i].f,
      tdee: tdee[i],
      tdeeRaw: tdeeRaw[i],
      tdeeFormula: formula[i],
      tdeeBest: tdeeBest[i],
      implied: implied[i],
      confidence: confidence[i],
      phase: phase[i],
      waistCm: m.w,
      neckCm: m.n,
      hipCm: m.h,
      bodyFat: m.bf ?? navy,
      bodyFatSource: m.bf != null ? 'manual' : navy != null ? 'navy' : null,
    };
    days[i] = day;
    byDate.set(date, day);
  }

  const elapsed = firstW >= 0 ? n - 1 - firstW : 0;
  return {
    days,
    byDate,
    start,
    asOf,
    alpha,
    firstWeighInIndex: firstW,
    lastWeighInIndex: lastWAll,
    calibrationDaysLeft: firstW >= 0 ? Math.max(0, opt.calibrationDays - elapsed) : opt.calibrationDays,
    today: days[n - 1],
  };
}

/** Belirli bir tarihten önceki/sonraki en yakın tartı günü */
export function lastWeighInOnOrBefore(result: EngineResult, index: number): EngineDay | null {
  for (let i = Math.min(index, result.days.length - 1); i >= 0; i--) {
    if (result.days[i].scale != null) return result.days[i];
  }
  return null;
}
