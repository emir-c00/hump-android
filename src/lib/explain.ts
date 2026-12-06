/**
 * Açık hesap ("hesap dökümü"): BMR → TDEE → kalori hedefi → makrolar → haftalık döngü adımlarını
 * kullanıcıya formülüyle birlikte göstermek için satırlar üretir. Hesabın kendisi formulas/targets
 * modüllerindedir; bu dosya yalnızca aynı sayıları okunur hale getirir ve kaynakları listeler.
 */
import type { GoalType, MacroSettings, Profile } from '../types';
import { ACTIVITY_LEVELS, KCAL_PER_KG, type EnergyBreakdown } from './formulas';
import { fmtKcal, fmtKg, fmtPct, round5, fmtPctPoss } from './format';
import { computeCalorieTarget, cycleCalories, proteinGrams } from './targets';
import { RHO_FAT, RHO_LEAN, type AnchorSource, type BodyCompEstimate, type FatBurned } from './bodyComp';

export interface CalcLine {
  label: string;
  expr: string;
  result: string;
  /** Satırın vurgulanacak sonuç olduğu (ör. TDEE, günlük hedef) */
  strong?: boolean;
}

export type SourceId =
  | 'navy'
  | 'katch'
  | 'mifflin'
  | 'frankenfield'
  | 'activity'
  | 'kcalPerKg'
  | 'helms'
  | 'morton'
  | 'macrofactor'
  | 'hall2008'
  | 'forbes'
  | 'ballor'
  | 'ace'
  | 'deurenberg';

export interface Source {
  short: string;
  full: string;
  use: string;
  url?: string;
}

export const SOURCES: Record<SourceId, Source> = {
  navy: {
    short: 'Hodgdon ve Beckett 1984',
    full: 'Hodgdon JA, Beckett MB. Prediction of percent body fat for U.S. Navy men (Rapor 84-11) ve women (Rapor 84-29) from body circumferences and height. Naval Health Research Center, San Diego.',
    use: 'Mezura ile yağ oranı (US Navy yöntemi)',
    url: 'https://apps.dtic.mil/sti/pdfs/ADA143890.pdf',
  },
  katch: {
    short: 'Cunningham 1991',
    full: 'Cunningham JJ. Body composition as a determinant of energy expenditure: a synthetic review and a proposed general prediction equation. Am J Clin Nutr. 1991;54(6):963–969.',
    use: 'Katch-McArdle olarak bilinen BMR = 370 + 21,6 × yağsız kütle',
  },
  mifflin: {
    short: 'Mifflin ve ark. 1990',
    full: 'Mifflin MD, St Jeor ST, Hill LA, Scott BJ, Daugherty SA, Koh YO. A new predictive equation for resting energy expenditure in healthy individuals. Am J Clin Nutr. 1990;51(2):241–247.',
    use: 'Yağ oranı bilinmiyorsa BMR',
  },
  frankenfield: {
    short: 'Frankenfield ve ark. 2005',
    full: 'Frankenfield D, Roth-Yousey L, Compher C. Comparison of predictive equations for resting metabolic rate in healthy nonobese and obese adults: a systematic review. J Am Diet Assoc. 2005;105(5):775–789.',
    use: 'Formül tahminleri bireyde yaklaşık ±%10 sapabilir',
  },
  activity: {
    short: 'Standart aktivite çarpanları',
    full: 'Harris-Benedict ve Katch-McArdle hesaplarında kullanılan klasik 1,2 / 1,375 / 1,55 / 1,725 / 1,9 seti. Fizyolojik bağlam: FAO/WHO/UNU (2004) Human Energy Requirements, fiziksel aktivite düzeyi (PAL) aralıkları.',
    use: 'TDEE = BMR × aktivite çarpanı',
    url: 'https://www.fao.org/4/y5686e/y5686e07.htm',
  },
  kcalPerKg: {
    short: '7700 kcal/kg kuralı',
    full: 'Wishnofsky M. Caloric equivalents of gained or lost weight. Am J Clin Nutr. 1958;6:542–546. Sınırlılıkları için: Hall KD. What is the required energy deficit per unit weight loss? Int J Obes. 2008;32:573–576.',
    use: 'Haftalık hız → günlük kalori açığı; adaptif TDEE bu sabitin hatasını zamanla düzeltir',
  },
  helms: {
    short: 'Helms ve ark. 2014',
    full: 'Helms ER, Aragon AA, Fitschen PJ. Evidence-based recommendations for natural bodybuilding contest preparation: nutrition and supplementation. J Int Soc Sports Nutr. 2014;11:20.',
    use: 'Kilo verme hızı haftada %0,5–1; protein 2,3–3,1 g/kg yağsız kütle; yağ kalorinin %15–30’u',
  },
  morton: {
    short: 'Morton ve ark. 2018',
    full: 'Morton RW ve ark. A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength in healthy adults. Br J Sports Med. 2018;52(6):376–384.',
    use: 'Kas kazanımında fayda ≈1,6 g/kg/gün civarında düzleşir (güven aralığının üstü ≈2,2)',
  },
  hall2008: {
    short: 'Hall 2008',
    full: 'Hall KD. What is the required energy deficit per unit weight loss? Int J Obes. 2008;32(3):573–576.',
    use: 'Enerji yoğunlukları: yağ dokusu 39,5 MJ/kg (≈9.441 kcal), yağsız doku 7,6 MJ/kg (≈1.816 kcal)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/17848938/',
  },
  forbes: {
    short: 'Forbes 1987; Hall 2007',
    full: 'Forbes GB. Lean body mass–body fat interrelationships in humans. Nutr Rev. 1987;45(8):225–231. Hall KD. Body fat and fat-free mass inter-relationships: Forbes’s theory revisited. Br J Nutr. 2007;97(6):1059–1063.',
    use: 'Kilo değişiminde yağsız kütle payı yağ kütlesine bağlı: dYağsız = 10,4 × dYağ ÷ Yağ',
    url: 'https://pubmed.ncbi.nlm.nih.gov/17367567/',
  },
  ballor: {
    short: 'Ballor ve Poehlman 1994',
    full: 'Ballor DL, Poehlman ET. Exercise-training enhances fat-free mass preservation during diet-induced weight loss: a meta-analytical finding. Int J Obes Relat Metab Disord. 1994;18(1):35–40.',
    use: 'Diyete antrenman eklenince kilo kaybının yağsız kütleden gelen payı yaklaşık yarıya iner (erkeklerde %28 → %13)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/8130813/',
  },
  ace: {
    short: 'ACE yağ oranı sınıfları',
    full: 'American Council on Exercise (ACE), Personal Trainer Manual. Erkek / kadın: esansiyel %2–5 / %10–13, sporcu %6–13 / %14–20, fitness %14–17 / %21–24, ortalama %18–24 / %25–31, obezite %25+ / %32+.',
    use: 'Yağ oranının sınıfı ve o sınıfın genel özellikleri',
    url: 'https://www.acefitness.org/resources/everyone/tools-calculators/percent-body-fat-calculator/',
  },
  deurenberg: {
    short: 'Deurenberg ve ark. 1991',
    full: 'Deurenberg P, Weststrate JA, Seidell JC. Body mass index as a measure of body fatness: age- and sex-specific prediction formulas. Br J Nutr. 1991;65(2):105–114.',
    use: 'Yağ oranı hiç girilmediyse BMI’den kaba tahmin',
  },
  macrofactor: {
    short: 'MacroFactor bilgi bankası',
    full: 'MacroFactor / Stronger By Science: harcama (expenditure) algoritması, trend kilo ve yargısız (adherence-neutral) koçluk dokümantasyonu.',
    use: 'Adaptif TDEE = alınan kalori − trend kilo değişiminin enerji karşılığı',
    url: 'https://help.macrofactorapp.com/dashboard/expenditure',
  },
};

const n1 = (v: number) => fmtKg(v);
const pctOf = (v: number) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(v / 100);
const factorText = (f: number) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(f);

/** BMR ve TDEE adımları */
export function explainEnergy(b: EnergyBreakdown, profile: Pick<Profile, 'sex' | 'age' | 'heightCm' | 'bodyFatPct'>): {
  lines: CalcLine[];
  comparison: CalcLine | null;
} {
  const lines: CalcLine[] = [];
  const mifflinExpr = `10 × ${n1(b.weightKg)} + 6,25 × ${fmtKcal(profile.heightCm)} − 5 × ${profile.age} ${profile.sex === 'male' ? '+ 5' : '− 161'}`;
  if (b.method === 'katch' && b.leanMassKg != null && b.fatMassKg != null) {
    lines.push({
      label: 'Yağsız kütle',
      expr: `${n1(b.weightKg)} × (1 − ${pctOf(profile.bodyFatPct as number)})`,
      result: `${n1(b.leanMassKg)} kg`,
    });
    lines.push({ label: 'Yağ kütlesi', expr: `${n1(b.weightKg)} − ${n1(b.leanMassKg)}`, result: `${n1(b.fatMassKg)} kg` });
    lines.push({ label: 'BMR (Katch-McArdle)', expr: `370 + 21,6 × ${n1(b.leanMassKg)}`, result: `${fmtKcal(b.bmr)} kcal` });
  } else {
    lines.push({ label: 'BMR (Mifflin-St Jeor)', expr: mifflinExpr, result: `${fmtKcal(b.bmr)} kcal` });
  }
  lines.push({
    label: 'Başlangıç TDEE',
    expr: `${fmtKcal(b.bmr)} × ${factorText(b.factor)} (${ACTIVITY_LEVELS[b.activity].label.toLocaleLowerCase('tr-TR')})`,
    result: `${fmtKcal(b.tdee)} kcal`,
    strong: true,
  });
  const comparison: CalcLine | null =
    b.method === 'katch' ? { label: 'Karşılaştırma: Mifflin-St Jeor BMR', expr: mifflinExpr, result: `${fmtKcal(b.mifflin)} kcal` } : null;
  return { lines, comparison };
}

/** Hız → günlük açık/fazla → günlük ortalama hedef */
export function explainTarget(p: {
  tdee: number;
  tdeeLabel: string;
  goalType: GoalType;
  ratePct: number;
  weightKg: number;
  floor: number;
}): { lines: CalcLine[]; target: number; floorActive: boolean; rawTarget: number; kgPerWeek: number } {
  const t = computeCalorieTarget({ tdee: p.tdee, goalType: p.goalType, ratePct: p.ratePct, weightKg: p.weightKg, floor: p.floor });
  const lines: CalcLine[] = [];
  if (p.goalType === 'maintain') {
    lines.push({ label: 'Günlük ortalama hedef', expr: `${p.tdeeLabel} = ${fmtKcal(p.tdee)}`, result: `${fmtKcal(t.target)} kcal`, strong: true });
    return { lines, target: t.target, floorActive: t.floorActive, rawTarget: t.raw, kgPerWeek: 0 };
  }
  const kg = Math.abs(t.plannedKgPerWeek);
  const daily = (kg * KCAL_PER_KG) / 7;
  const sign = p.goalType === 'cut' ? '−' : '+';
  lines.push({ label: 'Haftalık hedef değişim', expr: `${fmtPct(p.ratePct, 2)} × ${n1(p.weightKg)} kg`, result: `${sign}${fmtKg(kg, 2)} kg` });
  lines.push({
    label: p.goalType === 'cut' ? 'Günlük kalori açığı' : 'Günlük kalori fazlası',
    expr: `${fmtKg(kg, 2)} × ${fmtKcal(KCAL_PER_KG)} ÷ 7`,
    result: `${fmtKcal(daily)} kcal`,
  });
  lines.push({
    label: 'Günlük ortalama hedef',
    expr: `${fmtKcal(p.tdee)} ${sign} ${fmtKcal(daily)} = ${fmtKcal(t.raw)}, 5’e yuvarlandı`,
    result: `${fmtKcal(t.floorActive ? round5(t.raw) : t.target)} kcal`,
    strong: !t.floorActive,
  });
  if (t.floorActive) {
    lines.push({ label: 'Kalori tabanı devrede', expr: `hedef ${fmtKcal(p.floor)} kcal’nin altına inmez`, result: `${fmtKcal(t.target)} kcal`, strong: true });
  }
  return { lines, target: t.target, floorActive: t.floorActive, rawTarget: t.raw, kgPerWeek: t.effectiveKgPerWeek };
}

const REF_LABEL: Record<MacroSettings['proteinRef'], string> = { current: 'güncel kilo', goal: 'hedef kilo', lean: 'yağsız kütle' };

/** Protein → kalan kalori → karb/yağ */
export function explainMacros(calories: number, settings: MacroSettings, refKg: number, refIsLean: boolean): CalcLine[] {
  const protein = Math.max(0, proteinGrams(settings, refKg));
  const pKcal = protein * 4;
  const rest = Math.max(0, calories - pKcal);
  const share = Math.min(100, Math.max(0, settings.carbSharePct));
  const carbs = (rest * share) / 100 / 4;
  const fat = (rest * (100 - share)) / 100 / 9;
  const refName = settings.proteinRef === 'lean' && !refIsLean ? 'güncel kilo' : REF_LABEL[settings.proteinRef];
  return [
    {
      label: 'Protein',
      expr: settings.proteinMode === 'fixed' ? 'sabit miktar × 4 kcal' : `${fmtKg(settings.proteinPerKg)} g × ${n1(refKg)} kg (${refName})`,
      result: `${Math.round(protein)} g, ${fmtKcal(pKcal)} kcal`,
    },
    { label: 'Kalan kalori', expr: `${fmtKcal(calories)} − ${fmtKcal(pKcal)}`, result: `${fmtKcal(rest)} kcal` },
    { label: 'Karbonhidrat', expr: `${fmtKcal(rest)} × ${fmtPct(share, 0)} ÷ 4`, result: `${Math.round(carbs)} g` },
    {
      label: 'Yağ',
      expr: `${fmtKcal(rest)} × ${fmtPct(100 - share, 0)} ÷ 9`,
      result: `${Math.round(fat)} g, kalorinin ${fmtPctPoss(calories > 0 ? ((fat * 9) / calories) * 100 : 0, 0)}`,
    },
  ];
}

/** Yüksek günler: normal = 7·ort / (7 + h·X), yüksek = normal × (1 + X) */
export function explainCycling(avg: number, cycling: MacroSettings['cycling'], floor: number): CalcLine[] | null {
  const split = cycleCalories(avg, cycling, floor);
  if (!split.active) return null;
  const h = cycling.highDays.length;
  const x = cycling.boostPct / 100;
  const xText = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(x);
  return [
    { label: 'Normal gün', expr: `7 × ${fmtKcal(avg)} ÷ (7 + ${h} × ${xText})`, result: `${fmtKcal(split.low)} kcal` },
    { label: 'Yüksek gün', expr: `${fmtKcal(split.low)} × ${factorText(1 + x)}`, result: `${fmtKcal(split.high)} kcal` },
    {
      label: 'Haftalık toplam',
      expr: `${7 - h} × ${fmtKcal(split.low)} + ${h} × ${fmtKcal(split.high)}, yuvarlama farkı haftanın son gününe`,
      result: `${fmtKcal(7 * avg)} kcal`,
      strong: true,
    },
  ];
}

const ANCHOR_TEXT: Record<AnchorSource, string> = {
  manual: 'elle girilen ölçüm',
  navy: 'mezura ölçümü (US Navy)',
  profile: 'kurulumdaki yağ oranı',
  bmi: 'BMI’den kaba tahmin',
};

const kg1 = (v: number) => fmtKg(v);
const share3 = (v: number) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(v);

/** İlerleme kartının hesap dökümü: başlangıç yağ kütlesi → açık → yakılan yağ → hedefteki yağ oranı */
export function explainBodyComp(p: {
  est: BodyCompEstimate;
  burned: FatBurned | null;
  anchorDate: string;
}): { lines: CalcLine[]; sources: SourceId[] } {
  const { est, burned } = p;
  const a = est.anchor;
  const lines: CalcLine[] = [];
  const ffm = a.weightKg - a.fatKg;
  lines.push({
    label: 'Yağ oranı başlangıcı',
    expr: `${ANCHOR_TEXT[a.source]}, ${p.anchorDate}: ${fmtPct(a.bodyFatPct, 1)} × ${kg1(a.weightKg)} kg`,
    result: `${kg1(a.fatKg)} kg yağ`,
  });
  lines.push({ label: 'Yağsız kütle', expr: `${kg1(a.weightKg)} − ${kg1(a.fatKg)}`, result: `${kg1(ffm)} kg` });
  if (burned && burned.days > 0) {
    const share = burned.fatShare;
    lines.push({
      label: 'Toplam enerji açığı',
      expr: `${burned.days} gün, her gün tahmini harcama − yenen`,
      result: `${fmtKcal(burned.totalDeficit)} kcal`,
    });
    lines.push({
      label: 'Açığın yağdan gelen payı',
      expr: `${kg1(burned.fatMass0)} ÷ (${kg1(burned.fatMass0)} + 10,4 × ${fmtKcal(RHO_LEAN)} ÷ ${fmtKcal(RHO_FAT)})`,
      result: fmtPct(share * 100, 1),
    });
    lines.push({
      label: 'Yakılan yağ',
      expr: `${fmtKcal(burned.totalDeficit)} × ${share3(share)} ÷ ${fmtKcal(RHO_FAT)} kcal/kg`,
      result: `${fmtKg(burned.fatKg, 2)} kg`,
      strong: true,
    });
    lines.push({
      label: 'Yağsız doku',
      expr: `${fmtKcal(burned.totalDeficit)} × ${share3(1 - share)} ÷ ${fmtKcal(RHO_LEAN)} kcal/kg`,
      result: `${fmtKg(burned.leanKg, 2)} kg`,
    });
  }
  lines.push({
    label: 'Güncel tahmin',
    expr: `trend kilo ${kg1(est.current.weightKg)} kg, Forbes eğrisiyle`,
    result: `${fmtPct(est.current.bodyFatPct, 1)}, ${kg1(est.current.fatKg)} kg yağ`,
  });
  if (est.goal) {
    const g = est.goal;
    lines.push({
      label: 'Hedefte yağ, yalnız diyetle',
      expr: `Y + ${kg1(ffm)} + 10,4 × ln(Y ÷ ${kg1(a.fatKg)}) = ${kg1(g.weightKg)}`,
      result: `${kg1(g.high.fatKg)} kg, ${fmtPct(g.high.bodyFatPct, 1)}`,
      strong: g.high === g.low,
    });
    if (g.low !== g.high) {
      lines.push({
        label: 'Hedefte yağ, antrenmanla',
        expr: 'aynı denklem, 10,4 yerine 5,2 (yağsız kütle kaybı yarıya iner)',
        result: `${kg1(g.low.fatKg)} kg, ${fmtPct(g.low.bodyFatPct, 1)}`,
        strong: true,
      });
    }
  }
  lines.push({
    label: 'ACE sınıfı',
    expr: `şu an ${est.currentBand.name.toLocaleLowerCase('tr-TR')} (${est.currentBand.range})`,
    result: est.goalBand ? `hedefte ${est.goalBand.name.toLocaleLowerCase('tr-TR')}` : est.currentBand.name,
  });
  const sources: SourceId[] = [];
  if (a.source === 'navy') sources.push('navy');
  if (a.source === 'bmi') sources.push('deurenberg');
  sources.push('hall2008', 'forbes');
  if (est.goal && est.goal.low !== est.goal.high) sources.push('ballor');
  sources.push('ace');
  return { lines, sources };
}
