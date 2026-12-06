/**
 * Vücut kompozisyonu tahminleri (Strateji'deki "İlerlemen" kartı): şimdiye kadar yakılan yağ, hedef
 * kilodaki tahmini yağ oranı ve bu oranın ACE sınıfı.
 *
 * Enerji yoğunlukları (Hall 2008): yağ dokusu ρF = 39,5 MJ/kg ≈ 9.441 kcal/kg,
 * yağsız doku ρL = 7,6 MJ/kg ≈ 1.816 kcal/kg.
 *
 * Forbes eğrisi (Forbes 1987; Hall 2007): kilo değişirken yağsız kütle, yağ kütlesine bağlı olarak
 * dFFM = k · C · dFM / FM kadar değişir, C = 10,4 kg. k = 1 yalnızca diyetle verilen kilodur.
 * Diyete antrenman eklenince kilo kaybının yağsız kütleden gelen payı yaklaşık yarıya iner
 * (Ballor ve Poehlman 1994), bu yüzden iyi senaryo için k = 0,5 kullanılır.
 *
 * Enerji açığının yağ ve yağsız doku arasındaki paylaşımı:
 *   ΔE = ρF·ΔFM + ρL·ΔFFM,  ΔFFM = k·C·ΔFM/FM
 *   ⇒ ΔFM = ΔE/ρF · FM / (FM + k·C·ρL/ρF)      (C·ρL/ρF ≈ 2,0 kg)
 *
 * Hedef kilodaki yağ kütlesi: Forbes eğrisini başlangıç noktasından integre etmek
 *   FM + FFM₀ + k·C·ln(FM / FM₀) = Hedef kilo
 * denkleminin çözümünü verir (sayısal olarak, ikiye bölme yöntemiyle).
 */
import type { ISODate, Profile, Sex } from '../types';
import type { EngineResult } from './engine';
import { hasBodyFat } from './formulas';

/** Yağ dokusu enerji yoğunluğu, kcal/kg (39,5 MJ/kg) */
export const RHO_FAT = 39_500 / 4.184;
/** Yağsız doku enerji yoğunluğu, kcal/kg (7,6 MJ/kg) */
export const RHO_LEAN = 7_600 / 4.184;
/** Forbes sabiti, kg */
export const FORBES_C = 10.4;
/** Yalnızca diyet */
export const K_DIET = 1;
/** Diyet + direnç antrenmanı ve yeterli protein: yağsız kütle kaybı yaklaşık yarıya iner */
export const K_TRAINED = 0.5;

/** Enerji cinsinden Forbes sabiti: k·C·ρL/ρF (k = 1 için ≈ 2,0 kg) */
export function energyForbesC(k = K_DIET): number {
  return (k * FORBES_C * RHO_LEAN) / RHO_FAT;
}

/** Belirli bir yağ kütlesinde enerji açığının yağ dokusundan karşılanan payı (0–1) */
export function fatEnergyShare(fatMassKg: number, k = K_DIET): number {
  const fm = Math.max(0.5, fatMassKg);
  return fm / (fm + energyForbesC(k));
}

export interface FatChange {
  /** Kaybedilen yağ (kg, + kayıp) */
  fatKg: number;
  /** Kaybedilen yağsız kütle (kg, + kayıp) */
  leanKg: number;
  /** Açığın yağdan karşılanan kısmı (kcal) */
  fatKcal: number;
  /** Net toplam açık (kcal, + açık, − fazla) */
  totalKcal: number;
}

/**
 * Günlük açıkları sırayla uygular: yağ kütlesi azaldıkça açığın yağdan gelen payı da azalır.
 * Fazla verilen günler (negatif açık) yağ ve yağsız kütle ekler.
 */
export function fatFromDeficits(deficitsKcal: number[], fatMass0: number, k = K_DIET): FatChange {
  let fm = fatMass0;
  let fatKg = 0;
  let leanKg = 0;
  let fatKcal = 0;
  let totalKcal = 0;
  for (const d of deficitsKcal) {
    if (!Number.isFinite(d)) continue;
    const share = fatEnergyShare(fm, k);
    const dFat = (d * share) / RHO_FAT;
    fatKg += dFat;
    leanKg += (d * (1 - share)) / RHO_LEAN;
    fatKcal += d * share;
    totalKcal += d;
    fm = Math.max(0.5, fm - dFat);
  }
  return { fatKg, leanKg, fatKcal, totalKcal };
}

/**
 * Forbes eğrisi üzerinde (W₀, FM₀) noktasından hedef kiloya giderken yağ kütlesi:
 * FM + (W₀ − FM₀) + k·C·ln(FM/FM₀) = hedef. Sol taraf FM'de kesin artan olduğundan tek çözüm vardır.
 */
export function forbesFatMass(weight0: number, fatMass0: number, targetWeight: number, k = K_DIET): number {
  const ffm0 = weight0 - fatMass0;
  const f = (fm: number) => fm + ffm0 + k * FORBES_C * Math.log(fm / fatMass0) - targetWeight;
  let lo = 1e-4;
  let hi = 2 * Math.max(targetWeight, fatMass0, 1);
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

/** Deurenberg ve ark. 1991, BMI'den yağ oranı (yalnızca ölçü yoksa kaba tahmin): 1,2·BMI + 0,23·yaş − 10,8·erkek − 5,4 */
export function deurenbergBodyFat(sex: Sex, age: number, weightKg: number, heightCm: number): number {
  const bmi = weightKg / (heightCm / 100) ** 2;
  return 1.2 * bmi + 0.23 * age - 10.8 * (sex === 'male' ? 1 : 0) - 5.4;
}

// ── ACE yağ oranı sınıfları ─────────────────────────────────────────────

export type BodyFatBandId = 'essential' | 'athletes' | 'fitness' | 'average' | 'obese';

export interface BodyFatBand {
  id: BodyFatBandId;
  name: string;
  /** "%18–24" */
  range: string;
  /** Bu orandaki birinde genelde görülen belirgin özellikler, tek cümle */
  summary: string;
  /** Sağlıklı sınırın altında: hedef olarak önerilmez */
  belowHealthy?: boolean;
}

/** ACE sınıflarının alt sınırları (tam sayı %, yuvarlanmış değerle karşılaştırılır) */
const ACE_LOWER: Record<Sex, Record<Exclude<BodyFatBandId, 'essential'>, number>> = {
  male: { athletes: 6, fitness: 14, average: 18, obese: 25 },
  female: { athletes: 14, fitness: 21, average: 25, obese: 32 },
};

const BANDS: Record<Sex, Record<BodyFatBandId, Omit<BodyFatBand, 'id'>>> = {
  male: {
    essential: {
      name: 'Esansiyel yağ',
      range: '%2–5',
      belowHealthy: true,
      summary: 'yaşam için gereken en düşük düzey; uzun süre korunması sağlıklı değil.',
    },
    athletes: { name: 'Sporcu', range: '%6–13', summary: 'karın kasları ve kollarda damarlar belirgin, kas hatları net.' },
    fitness: { name: 'Fitness', range: '%14–17', summary: 'karın kaslarının üst kısmı seçilir, omuz ve kollarda kas hatları görünür.' },
    average: {
      name: 'Ortalama',
      range: '%18–24',
      summary: 'karın düzleşir, kol ve omuzlarda kas hatları seçilmeye başlar; bel ve yanlarda biraz yağ kalır.',
    },
    obese: { name: 'Obezite aralığı', range: '%25 ve üstü', summary: 'göbek ve bel çevresinde belirgin yağ, kas hatları pek görünmez.' },
  },
  female: {
    essential: {
      name: 'Esansiyel yağ',
      range: '%10–13',
      belowHealthy: true,
      summary: 'yaşam için gereken en düşük düzey; adet düzeni bozulabilir, uzun süre korunması sağlıklı değil.',
    },
    athletes: { name: 'Sporcu', range: '%14–20', summary: 'karın ve bacak kaslarında ayrımlar görünür, kollarda kas hatları belirgin.' },
    fitness: { name: 'Fitness', range: '%21–24', summary: 'karın düz, kol ve bacaklarda kas hatları seçilir; doğal kıvrımlar korunur.' },
    average: { name: 'Ortalama', range: '%25–31', summary: 'kas hatları pek seçilmez; bel, karın ve yüzde incelme belirgindir.' },
    obese: { name: 'Obezite aralığı', range: '%32 ve üstü', summary: 'karın, kalça ve basende belirgin yağ birikimi.' },
  },
};

/** ACE sınıfı (American Council on Exercise): değer yuvarlanıp tam sayı aralıklarla karşılaştırılır */
export function bodyFatBand(sex: Sex, bodyFatPct: number): BodyFatBand {
  const v = Math.round(bodyFatPct);
  const lower = ACE_LOWER[sex];
  const id: BodyFatBandId =
    v >= lower.obese ? 'obese' : v >= lower.average ? 'average' : v >= lower.fitness ? 'fitness' : v >= lower.athletes ? 'athletes' : 'essential';
  return { id, ...BANDS[sex][id] };
}

// ── Kişiye özel tahminler ───────────────────────────────────────────────

export type AnchorSource = 'manual' | 'navy' | 'profile' | 'bmi';

/** Yağ oranının bilindiği son nokta: hesapların başlangıcı */
export interface BodyFatAnchor {
  date: ISODate;
  weightKg: number;
  bodyFatPct: number;
  fatKg: number;
  source: AnchorSource;
}

/**
 * Önce son ölçüm (elle girilen yağ oranı ya da mezuradan US Navy), yoksa kurulumdaki yağ oranı
 * (başlangıç kilosunda), o da yoksa BMI'den kaba tahmin.
 */
export function bodyFatAnchor(profile: Profile, result: EngineResult): BodyFatAnchor {
  for (let i = result.days.length - 1; i >= 0; i--) {
    const d = result.days[i];
    if (d.bodyFat == null || d.bodyFatSource == null) continue;
    const weightKg = d.trend ?? d.scale ?? profile.startWeightKg;
    return { date: d.date, weightKg, bodyFatPct: d.bodyFat, fatKg: (weightKg * d.bodyFat) / 100, source: d.bodyFatSource };
  }
  const w = profile.startWeightKg;
  if (hasBodyFat(profile)) {
    const bf = profile.bodyFatPct as number;
    return { date: profile.startDate, weightKg: w, bodyFatPct: bf, fatKg: (w * bf) / 100, source: 'profile' };
  }
  const bf = Math.min(60, Math.max(5, deurenbergBodyFat(profile.sex, profile.age, w, profile.heightCm)));
  return { date: profile.startDate, weightKg: w, bodyFatPct: bf, fatKg: (w * bf) / 100, source: 'bmi' };
}

export interface CompositionPoint {
  weightKg: number;
  fatKg: number;
  leanKg: number;
  bodyFatPct: number;
}

function pointAt(anchor: BodyFatAnchor, weightKg: number, k: number): CompositionPoint {
  const fatKg = forbesFatMass(anchor.weightKg, anchor.fatKg, weightKg, k);
  return { weightKg, fatKg, leanKg: weightKg - fatKg, bodyFatPct: (fatKg / weightKg) * 100 };
}

export interface FatBurned {
  since: ISODate;
  /** Hesaba katılan (kalori girilmiş, bitmiş) gün sayısı */
  days: number;
  /** Bu aralıkta kalori girilmemiş ya da eksik sayılmış gün sayısı */
  missingDays: number;
  estimatedDays: number;
  /** Net toplam açık (kcal) */
  totalDeficit: number;
  fatKg: number;
  leanKg: number;
  /** Açığın yağdan karşılanan payı (ilk gün) */
  fatShare: number;
  /** Başlangıçtaki yağ kütlesi */
  fatMass0: number;
}

/**
 * `since` gününden dün dahil kalori girilen her bitmiş gün: açık = tahmini harcama (tdeeBest) − yenen.
 * Bugün sayılmaz (gün bitmedi). Girilmemiş günler tahmin edilmez, toplamın dışında kalır.
 */
export function fatBurnedSince(result: EngineResult, anchor: BodyFatAnchor, since: ISODate, today: ISODate, k = K_DIET): FatBurned {
  const deficits: number[] = [];
  let missing = 0;
  let estimated = 0;
  let startWeight: number | null = null;
  for (const d of result.days) {
    if (d.date < since || d.date >= today) continue;
    if (startWeight == null) startWeight = d.trend ?? d.scale ?? null;
    if (d.intake == null) {
      missing++;
      continue;
    }
    if (d.status === 'estimated') estimated++;
    deficits.push(d.tdeeBest - d.intake);
  }
  const w0 = startWeight ?? anchor.weightKg;
  const fatMass0 = forbesFatMass(anchor.weightKg, anchor.fatKg, w0, k);
  const change = fatFromDeficits(deficits, fatMass0, k);
  return {
    since,
    days: deficits.length,
    missingDays: missing,
    estimatedDays: estimated,
    totalDeficit: change.totalKcal,
    fatKg: change.fatKg,
    leanKg: change.leanKg,
    fatShare: fatEnergyShare(fatMass0, k),
    fatMass0,
  };
}

export interface BodyCompEstimate {
  anchor: BodyFatAnchor;
  /** Güncel trend kilodaki tahmini kompozisyon (Forbes, k = 1) */
  current: CompositionPoint;
  /** Hedef kilodaki tahmin: üst = yalnız diyet (k = 1), alt = antrenmanla (k = 0,5). Kilo almada tek tahmin. */
  goal: { weightKg: number; high: CompositionPoint; low: CompositionPoint } | null;
  currentBand: BodyFatBand;
  goalBand: BodyFatBand | null;
}

export function estimateBodyComp(
  profile: Profile,
  result: EngineResult,
  currentWeightKg: number,
  goal: { type: 'cut' | 'maintain' | 'bulk'; weightKg: number },
): BodyCompEstimate {
  const anchor = bodyFatAnchor(profile, result);
  const current = pointAt(anchor, currentWeightKg, K_DIET);
  let goalEst: BodyCompEstimate['goal'] = null;
  if (goal.type !== 'maintain' && Math.abs(goal.weightKg - currentWeightKg) >= 0.05) {
    const high = pointAt(anchor, goal.weightKg, K_DIET);
    const low = goal.type === 'cut' ? pointAt(anchor, goal.weightKg, K_TRAINED) : high;
    goalEst = { weightKg: goal.weightKg, high, low };
  }
  const goalMid = goalEst ? (goalEst.high.bodyFatPct + goalEst.low.bodyFatPct) / 2 : null;
  return {
    anchor,
    current,
    goal: goalEst,
    currentBand: bodyFatBand(profile.sex, current.bodyFatPct),
    goalBand: goalMid != null ? bodyFatBand(profile.sex, goalMid) : null,
  };
}
