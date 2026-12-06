import { useEffect, useRef, useState } from 'react';
import { Camera, Check, ChevronDown, ChevronUp, Ruler } from 'lucide-react';
import type { DayLog, ISODate, NutritionStatus, WeightTag } from '../../types';
import { openPhoto, setState, showToast, useAppState, useToday, useView } from '../../store/store';
import { saveDay, updateProfile, type DayPatch } from '../../lib/state';
import { WEIGHT_TAGS } from '../../lib/labels';
import { fmtKcal, fmtKg, fmtSignedKcal, parseDecimal, toInputValue } from '../../lib/format';
import { navyBodyFat } from '../../lib/formulas';
import { NumberField } from '../ui/Field';
import { PhotoAddButton } from '../photos/PhotoAddButton';
import { prefersCameraOption } from '../../lib/native';
import { PhotoThumb } from '../photos/PhotoThumb';
import { POSE_LABEL } from '../../lib/progressLog';
import { Button, Chip, Segmented, Toggle, cx } from '../ui/primitives';
import { caloriesFromMacros, entryCalories, type KcalSource } from '../../lib/nutritionLog';

interface Draft {
  weight: string;
  tags: WeightTag[];
  status: NutritionStatus;
  protein: string;
  fat: string;
  carbs: string;
  waist: string;
  neck: string;
  hip: string;
  /** Elle girilen yağ oranı (%) */
  bf: string;
}

const MAX_GRAMS = 1500;

function draftFrom(log: DayLog | undefined): Draft {
  return {
    weight: toInputValue(log?.weightKg, 2),
    tags: log?.tags ?? [],
    status: log?.nutrition?.status ?? 'logged',
    protein: toInputValue(log?.nutrition?.protein, 0),
    fat: toInputValue(log?.nutrition?.fat, 0),
    carbs: toInputValue(log?.nutrition?.carbs, 0),
    waist: toInputValue(log?.measurements?.waistCm),
    neck: toInputValue(log?.measurements?.neckCm),
    hip: toInputValue(log?.measurements?.hipCm),
    bf: toInputValue(log?.measurements?.bodyFatPct),
  };
}

function sourceFrom(log: DayLog | undefined): KcalSource | null {
  const n = log?.nutrition;
  if (!n || n.status === 'skipped' || n.calories == null) return null;
  return { protein: n.protein, fat: n.fat, carbs: n.carbs, kcal: n.calories, from: 'saved' };
}

/** Plandan sapan makrolar: "; protein −12 g, karbonhidrat −50 g" (sapmayanlar yazılmaz) */
function macroDiffText(p: number | undefined, f: number | undefined, c: number | undefined, plan: { protein: number; fat: number; carbs: number }): string {
  const parts = [
    p != null && Math.round(p - plan.protein) !== 0 ? `protein ${fmtSignedKcal(p - plan.protein)} g` : null,
    f != null && Math.round(f - plan.fat) !== 0 ? `yağ ${fmtSignedKcal(f - plan.fat)} g` : null,
    c != null && Math.round(c - plan.carbs) !== 0 ? `karbonhidrat ${fmtSignedKcal(c - plan.carbs)} g` : null,
  ].filter(Boolean);
  return parts.length ? `; ${parts.join(', ')}` : '';
}

/** Fotoğraf eklemek taslağı sıfırlamasın: yalnızca fotoğraf dışı alanlar değişince yeniden yükle */
function logKey(log: DayLog | undefined): string {
  if (!log) return '';
  const { photos: _photos, ...rest } = log;
  void _photos;
  return JSON.stringify(rest);
}

const gramError = (v: number | undefined, raw: string) => (raw.trim() && (v == null || v > MAX_GRAMS) ? 'Geçerli bir değer gir' : null);

/**
 * Günlük giriş: tartı (+ tek dokunuşla etiket), günün protein, yağ ve karbonhidratı (kalori bunlardan
 * hesaplanır), "Tahmini giriş" ve "Eksik say" seçenekleri, vücut ölçüleri ve fotoğraflar.
 */
export function DayEditor({ date, focus }: { date: ISODate; focus?: 'nutrition' }) {
  const state = useAppState();
  const { view } = useView();
  const plan = view?.targetsByDate.get(date) ?? null;
  const log = state.logs[date];
  const nutritionRef = useRef<HTMLDivElement>(null);
  const [whyOpen, setWhyOpen] = useState(false);
  const sex = state.profile?.sex ?? 'male';
  const heightCm = state.profile?.heightCm ?? 170;
  const [d, setD] = useState<Draft>(() => draftFrom(log));
  const [source, setSource] = useState<KcalSource | null>(() => sourceFrom(log));
  const [measureOpen, setMeasureOpen] = useState(() => log?.measurements != null);
  const [saved, setSaved] = useState(false);
  const today = useToday();
  const [applyBf, setApplyBf] = useState(true);
  const camera = prefersCameraOption();
  const latestMeasure = !Object.keys(state.logs).some((k) => k > date && state.logs[k].measurements);

  useEffect(() => {
    if (focus !== 'nutrition') return;
    const t = window.setTimeout(() => nutritionRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
    return () => window.clearTimeout(t);
  }, [focus, date]);

  const key = logKey(log);
  useEffect(() => {
    setD(draftFrom(log));
    setSource(sourceFrom(log));
    setSaved(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, key]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setD((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  };

  const weightVal = parseDecimal(d.weight);
  const weightError = d.weight.trim() && (weightVal == null || weightVal < 25 || weightVal > 350) ? 'Geçerli bir kilo gir (kg).' : null;
  const p = parseDecimal(d.protein);
  const f = parseDecimal(d.fat);
  const c = parseDecimal(d.carbs);
  const pError = gramError(p, d.protein);
  const fError = gramError(f, d.fat);
  const cError = gramError(c, d.carbs);
  const macros = { protein: p, fat: f, carbs: c };
  const macroKcal = caloriesFromMacros(macros);
  // Makrolar kayıtlı değerle (ya da plandan doldurulanla) aynıysa o kalori korunur
  const entry = entryCalories(macros, source);
  const kept = entry.kept;
  const calories = entry.calories ?? undefined;
  const kcalOnly = kept != null && macroKcal == null;
  const waist = parseDecimal(d.waist);
  const neck = parseDecimal(d.neck);
  const hip = parseDecimal(d.hip);
  const navy = navyBodyFat(sex, heightCm, waist, neck, hip);
  const bfManual = parseDecimal(d.bf);
  const bfError = d.bf.trim() && (bfManual == null || bfManual < 2 || bfManual > 70) ? '%2–70 arası' : null;
  const bfValue = bfError ? null : (bfManual ?? navy);
  const nutritionError = d.status !== 'skipped' && (!!pError || !!fError || !!cError);
  const hasError = !!weightError || nutritionError || !!bfError;
  const fillFromPlan = () => {
    if (!plan) return;
    setD((prev) => ({
      ...prev,
      status: prev.status === 'skipped' ? 'logged' : prev.status,
      protein: String(plan.protein),
      fat: String(plan.fat),
      carbs: String(plan.carbs),
    }));
    setSource({ protein: plan.protein, fat: plan.fat, carbs: plan.carbs, kcal: plan.calories, from: 'plan' });
    setSaved(false);
  };

  const save = () => {
    if (hasError) return;
    const patch: DayPatch = {};
    if (d.weight.trim()) {
      patch.weightKg = weightVal as number;
      patch.tags = d.tags;
    } else if (log?.weightKg != null) {
      patch.weightKg = null;
    }
    if (d.status === 'skipped') {
      patch.nutrition = { status: 'skipped' };
    } else if (calories != null) {
      patch.nutrition = { status: d.status, calories, protein: p, carbs: c, fat: f };
    } else if (log?.nutrition) {
      patch.nutrition = null;
    }
    const bodyFatPct = bfManual ?? undefined;
    patch.measurements =
      waist != null || neck != null || hip != null || bodyFatPct != null ? { waistCm: waist, neckCm: neck, hipCm: hip, bodyFatPct } : null;
    const bfToProfile = latestMeasure && applyBf && bfValue != null && measureOpen;
    setState((s) => {
      let next = saveDay(s, date, patch);
      if (bfToProfile && next.profile) next = updateProfile(next, { ...next.profile, bodyFatPct: Math.round((bfValue as number) * 10) / 10 }, today);
      return next;
    });
    setSaved(true);
    showToast(bfToProfile ? `Kaydedildi, yağ oranı %${fmtKg(bfValue as number)} olarak güncellendi` : 'Kaydedildi');
  };

  const toggleTag = (t: WeightTag) => set('tags', d.tags.includes(t) ? d.tags.filter((x) => x !== t) : [...d.tags, t]);

  return (
    <div className="space-y-4">
      {/* Tartı */}
      <div>
        <NumberField label="Tartı" unit="kg" value={d.weight} onChange={(v) => set('weight', v)} placeholder="ör. 82,4" error={weightError} onEnter={save} />
        <p className="mb-2 mt-3 text-[13px] text-ink-2">Tartı etiketi (isteğe bağlı)</p>
        <div className="flex flex-wrap gap-2">
          {WEIGHT_TAGS.map((t) => (
            <Chip key={t.id} active={d.tags.includes(t.id)} onClick={() => toggleTag(t.id)}>
              {d.tags.includes(t.id) && <Check size={14} aria-hidden="true" />}
              {t.label}
            </Chip>
          ))}
        </div>
      </div>

      {/* Beslenme: protein, yağ, karbonhidrat */}
      <div ref={nutritionRef} className="scroll-mt-4 border-t border-line pt-4">
        <div className="mb-2">
          <p className="text-[15px] font-semibold text-ink">Makrolar</p>
          <p className="text-[12.5px] text-ink-3">Gerçekte ne yediysen onu gir; plana uymasan da olur. Kalori makrolardan hesaplanır.</p>
        </div>
        {plan && d.status !== 'skipped' && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-2xl bg-raised px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-[12.5px] text-ink-2">
                Bu günün planı{plan.kind === 'high' ? ', yüksek gün' : ''}
              </p>
              <p className="num text-[15px] font-semibold text-ink">
                {plan.protein} P, {plan.fat} Y, {plan.carbs} K
                <span className="ml-1.5 text-[13px] font-medium text-ink-2">{fmtKcal(plan.calories)} kcal</span>
              </p>
            </div>
            <button
              type="button"
              onClick={fillFromPlan}
              className="shrink-0 rounded-full border border-line-strong px-3 py-1.5 text-[13px] text-ink hover:bg-hover"
            >
              Plana göre doldur
            </button>
          </div>
        )}
        <Segmented
          label="Kayıt türü"
          size="sm"
          value={d.status}
          onChange={(v) => set('status', v)}
          options={[
            { value: 'logged', label: 'Kayıtlı' },
            { value: 'estimated', label: 'Tahmini giriş' },
            { value: 'skipped', label: 'Eksik say' },
          ]}
        />
        {d.status === 'skipped' ? (
          <p className="mt-2.5 text-[13px] text-ink-2">
            Algoritmaya katılmaz ve 0 kalori sayılmaz. TDEE ve tahmini gerçek kilo, kayıtlı günlerin ortalamasıyla devam eder.
          </p>
        ) : (
          <>
            {d.status === 'estimated' && (
              <p className="mt-2.5 text-[13px] text-ink-2">Tahmini girişler hesaba katılır, ama güven skoruna yarım gün olarak yansır.</p>
            )}
            <div className="mt-3 grid grid-cols-3 gap-2">
              <NumberField label="Protein" unit="g" integer value={d.protein} onChange={(v) => set('protein', v)} error={pError} compact onEnter={save} />
              <NumberField label="Yağ" unit="g" integer value={d.fat} onChange={(v) => set('fat', v)} error={fError} compact onEnter={save} />
              <NumberField label="Karbonhidrat" unit="g" integer value={d.carbs} onChange={(v) => set('carbs', v)} error={cError} compact onEnter={save} />
            </div>
            <p className="num mt-2.5 text-[13.5px] text-ink-2" aria-live="polite">
              {kcalOnly && kept ? (
                <>
                  Bu gün için yalnızca toplam kayıtlı: <span className="font-semibold text-ink">{fmtKcal(kept.kcal)} kcal</span>. Makroları girersen toplam
                  onlardan hesaplanır.
                </>
              ) : calories != null ? (
                <>
                  Toplam <span className="font-semibold text-ink">{fmtKcal(calories)} kcal</span>
                  {kept && macroKcal != null && Math.abs(kept.kcal - macroKcal) >= 2
                    ? kept.from === 'plan'
                      ? ', planın kalorisi'
                      : `, kayıtlı toplam (makrolardan ${fmtKcal(macroKcal)})`
                    : ' = 4 × P + 9 × Y + 4 × K'}
                  {plan && !nutritionError && (
                    <>
                      . Plana göre <span className="font-semibold text-ink">{fmtSignedKcal(calories - plan.calories)} kcal</span>
                      {macroDiffText(p, f, c, plan)}
                    </>
                  )}
                  .
                </>
              ) : (
                'Protein, yağ ve karbonhidratı gir; toplam kalori burada görünür.'
              )}
            </p>
            <div className="mt-3 rounded-2xl border border-line px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => setWhyOpen((o) => !o)}
                aria-expanded={whyOpen}
                className="flex w-full items-center justify-between gap-2 text-left text-[13.5px] text-ink"
              >
                Plana uymasam hesap şaşar mı?
                {whyOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
              </button>
              {whyOpen && (
                <div className="mt-2 space-y-1.5 text-[13px] leading-snug text-ink-2">
                  <p>Hayır, yeter ki gerçekte yediğini gir. Harcaman (TDEE) planından değil, girdiğin kaloriden ve trend kilondan hesaplanır:</p>
                  <p className="num rounded-xl bg-raised px-2.5 py-1.5 text-ink">harcama = ortalama yediğin + trend kilo kaybı × 7.700 ÷ gün</p>
                  <p>
                    Her gün hedefin 200 kcal altında yiyip bunu girersen kilo biraz daha hızlı iner, ama hesap ikisini birlikte gördüğü için harcaman
                    aynı çıkar; check-in hedefini yükseltmez. Az yediğin kalori sonraki günlere de eklenmez.
                  </p>
                  <p>
                    Hesabı şaşırtan tek şey yediğin yerine hedefi yazmaktır: 200 kcal az yiyip hedefi girersen harcaman 200 kcal fazla görünür ve
                    hedefin yükselir. Emin değilsen “Tahmini giriş”, hiç bilmiyorsan “Eksik say” seç; boş gün 0 kalori sayılmaz.
                  </p>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Vücut ölçüleri */}
      <div className="border-t border-line pt-4">
        <button
          type="button"
          onClick={() => setMeasureOpen((o) => !o)}
          className="flex w-full items-center justify-between text-left"
          aria-expanded={measureOpen}
        >
          <span className="inline-flex items-center gap-2 text-[15px] font-semibold text-ink">
            <Ruler size={17} className="text-ink-3" aria-hidden="true" />
            Vücut ölçüleri
          </span>
          <span className="text-[13px] text-ink-2">haftalık, isteğe bağlı {measureOpen ? '▴' : '▾'}</span>
        </button>
        {measureOpen && (
          <div className="mt-3">
            <div className={cx('grid gap-2', sex === 'female' ? 'grid-cols-3' : 'grid-cols-2')}>
              <NumberField label="Bel" unit="cm" value={d.waist} onChange={(v) => set('waist', v)} compact />
              <NumberField label="Boyun" unit="cm" value={d.neck} onChange={(v) => set('neck', v)} compact />
              {sex === 'female' && <NumberField label="Kalça" unit="cm" value={d.hip} onChange={(v) => set('hip', v)} compact />}
            </div>
            <div className="mt-2">
              <NumberField
                label="Yağ oranı, elle (isteğe bağlı)"
                unit="%"
                value={d.bf}
                onChange={(v) => set('bf', v)}
                error={bfError}
                compact
                placeholder={navy != null ? `mezuradan %${fmtKg(navy)}` : 'ör. akıllı tartıdan'}
              />
            </div>
            <p className="mt-2 text-[13px] text-ink-2">
              {bfManual != null && !bfError ? (
                <>
                  Bu gün için elle girilen yağ oranı kullanılır: <span className="num font-semibold text-ink">%{fmtKg(bfManual)}</span>
                  {navy != null && <> (mezuradan %{fmtKg(navy)})</>}
                </>
              ) : navy != null ? (
                <>
                  US Navy formülüne göre tahmini yağ oranı: <span className="num font-semibold text-ink">%{fmtKg(navy)}</span>
                </>
              ) : sex === 'female' ? (
                'Yağ oranı için bel, boyun ve kalça ölçüsü gerekiyor (göbek hizası, boynun en ince yeri, kalçanın en geniş yeri).'
              ) : (
                'Yağ oranı için bel (göbek hizası) ve boyun (en ince yer) ölçüsü yeterli.'
              )}
            </p>
            {bfValue != null && latestMeasure && (
              <div className="mt-2">
                <Toggle
                  checked={applyBf}
                  onChange={setApplyBf}
                  label="Kurulumdaki yağ oranını da güncelle"
                  description="Başlangıç BMR’ı (Katch-McArdle) ve yağsız kütleye göre protein bu değerle yeniden hesaplanır."
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* İlerleme fotoğrafları */}
      <div className="border-t border-line pt-4">
        <p className="inline-flex items-center gap-2 text-[15px] font-semibold text-ink">
          <Camera size={17} className="text-ink-3" aria-hidden="true" />
          İlerleme fotoğrafları
        </p>
        <p className="mt-1 text-[12.5px] leading-snug text-ink-3">
          Seçtiğin anda kaydedilir ve yalnızca bu cihazda saklanır. Günlükte bu günün kilosu, ölçüleri ve yağ oranıyla eşlenir.
        </p>
        <div className="mt-2.5 grid grid-cols-4 gap-2">
          {(log?.photos ?? []).map((ph) => (
            <PhotoThumb key={ph.id} photo={ph} onOpen={() => openPhoto(ph.id)} label={`${POSE_LABEL[ph.pose]} fotoğrafını aç`} />
          ))}
          {camera && <PhotoAddButton date={date} source="camera" />}
          <PhotoAddButton date={date}>{camera ? 'Galeriden seç' : undefined}</PhotoAddButton>
        </div>
      </div>

      <Button variant="primary" className="w-full" onClick={save} disabled={hasError}>
        {saved ? (
          <>
            <Check size={18} aria-hidden="true" /> Kaydedildi
          </>
        ) : (
          'Kaydet'
        )}
      </Button>
    </div>
  );
}
