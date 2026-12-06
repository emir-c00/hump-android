import { useMemo, useState, type ReactNode } from 'react';
import { Camera, ChevronRight, Database, Hourglass, PauseCircle, Plus } from 'lucide-react';
import { openPhoto, openSheet, useView } from '../store/store';
import type { PlanEntry } from '../types';
import type { DerivedView } from '../lib/derive';
import type { Change } from '../lib/analytics';
import { RANGES, trendSeries, type Granularity, type RangeId } from '../lib/trendView';
import { ENGINE_DEFAULTS } from '../lib/engine';
import { formatDayMonth, formatShort, formatWithWeekday, relativeDay } from '../lib/date';
import { fmtKcal, fmtKg, fmtPctPoss, fmtSignedKcal, fmtSignedKg, fmtSignedPct } from '../lib/format';
import { CONFIDENCE_LABEL } from '../lib/labels';
import { TrendChart } from '../components/charts/TrendChart';
import { TdeeChart } from '../components/charts/TdeeChart';
import { BodyFatChart } from '../components/charts/BodyFatChart';
import { C } from '../components/charts/chartKit';
import { ConfidenceGauge } from '../components/charts/ConfidenceGauge';
import { PhotoAddButton } from '../components/photos/PhotoAddButton';
import { ProgressLog } from '../components/photos/ProgressLog';
import { NutritionLogCard } from '../components/log/NutritionLogCard';
import { prefersCameraOption } from '../lib/native';
import { Card, KeyGlyph, PageHeader, Segmented, StatBox, cx } from '../components/ui/primitives';

function RangePills({ value, onChange }: { value: RangeId; onChange: (v: RangeId) => void }) {
  return (
    <div role="radiogroup" aria-label="Zaman aralığı" className="flex gap-1">
      {RANGES.map((r) => {
        const active = r.id === value;
        return (
          <button
            key={r.id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={r.name}
            onClick={() => onChange(r.id)}
            className={cx(
              'num h-8 min-w-[40px] rounded-full px-2.5 text-[13.5px] font-semibold transition-colors',
              active ? 'bg-ink text-night' : 'text-ink-2 hover:bg-raised hover:text-ink',
            )}
          >
            {r.label}
          </button>
        );
      })}
    </div>
  );
}

function WeightTrendSection({ view }: { view: DerivedView }) {
  const [range, setRange] = useState<RangeId>('1A');
  const [gran, setGran] = useState<Granularity>('daily');
  const [implied, setImplied] = useState(false);
  const series = useMemo(() => trendSeries(view.result, range, gran), [view.result, range, gran]);
  const rangeText = `${formatShort(series.start)} – ${formatShort(series.end)}`;

  return (
    <Card>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-[13px] text-ink-2">Ortalama</p>
          <p className="num text-[32px] font-semibold leading-tight text-ink">
            {series.average != null ? fmtKg(series.average) : '–'}
            <span className="ml-1 text-[15px] font-medium text-ink-2">kg</span>
          </p>
          <p className="text-[12.5px] text-ink-3">{rangeText}</p>
        </div>
        <div>
          <p className="text-[13px] text-ink-2">Fark</p>
          <p className="num text-[32px] font-semibold leading-tight text-ink">
            {series.difference != null ? fmtSignedKg(series.difference) : '–'}
            <span className="ml-1 text-[15px] font-medium text-ink-2">kg</span>
          </p>
          <p className="text-[12.5px] text-ink-3">trend kilo, aralığın başından bugüne</p>
        </div>
      </div>

      <div className="mt-3">
        <TrendChart points={series.points} granularity={gran} showImplied={implied} />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <RangePills value={range} onChange={setRange} />
        <Segmented
          label="Görünüm"
          size="sm"
          value={gran}
          onChange={setGran}
          options={[
            { value: 'daily', label: 'Günlük' },
            { value: 'weekly', label: 'Haftalık' },
          ]}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-raised px-3.5 py-2.5">
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13.5px] text-ink">
          <li className="inline-flex items-center gap-1.5">
            <KeyGlyph kind="line" color={C.scale} /> Tartı kilosu
          </li>
          <li className="inline-flex items-center gap-1.5">
            <KeyGlyph kind="hollow" color={C.trend} /> Trend kilo
          </li>
          {implied && (
            <li className="inline-flex items-center gap-1.5">
              <KeyGlyph kind="dash" color={C.energy} /> Tahmini gerçek
            </li>
          )}
        </ul>
        <button
          type="button"
          aria-pressed={implied}
          onClick={() => setImplied((v) => !v)}
          className={cx(
            'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors',
            implied ? 'border-lavender/70 bg-lavender-soft text-ink' : 'border-line-strong text-ink-2 hover:text-ink',
          )}
        >
          <KeyGlyph kind="dash" color={C.energy} />
          Kalori bazlı kilo
        </button>
      </div>
      <p className="mt-2 text-[12.5px] text-ink-3">
        Halka içindeki tartılar etiketli günlerdir (tuzlu yemek, kötü uyku…). Bir noktaya dokun: tartı, trend ve etiket birlikte görünür.
      </p>
    </Card>
  );
}

function ChangeRow({ label, change, days }: { label: string; change: Change | null; days: number }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <span className="text-[15px] text-ink">{label}</span>
      {change ? (
        <span className="text-right">
          <span className="num text-[18px] font-semibold text-ink">{fmtSignedKg(change.kg)} kg</span>
          <span className="num ml-1.5 text-[13px] text-ink-2">{fmtSignedPct(change.pct, 1)}</span>
          {change.spanDays < days && <span className="block text-[12px] text-ink-3">{change.spanDays} günlük veriyle</span>}
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-[14px] text-ink-2">
          <Hourglass size={15} aria-hidden="true" className="text-lavender" />
          Bekleniyor <span className="num text-ink-3">-- kg</span>
        </span>
      )}
    </div>
  );
}

function MetricRow({ box, title, children }: { box: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3.5 py-3">
      {box}
      <div className="min-w-0">
        <p className="text-[15px] font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-ink-2">{children}</p>
      </div>
    </li>
  );
}

function InsightsSection({ view }: { view: DerivedView }) {
  const d = view.result.today;
  const lastScale = view.result.lastWeighInIndex >= 0 ? view.result.days[view.result.lastWeighInIndex] : null;
  const water = lastScale?.scale != null && lastScale.implied != null ? lastScale.scale - lastScale.implied : null;
  const rate = view.weeklyRate;
  const deficit = view.energyDeficit;
  const proj = view.projection30;
  const ratePct = rate != null && d.trend ? (rate / d.trend) * 100 : null;

  return (
    <section aria-labelledby="ins-title" className="space-y-3">
      <h2 id="ins-title" className="text-[21px] font-semibold text-ink">
        İçgörüler ve veriler
      </h2>
      <Card>
        <div className="divide-y divide-line">
          <ChangeRow label="30 günlük değişim" change={view.change30} days={30} />
          <ChangeRow label="90 günlük değişim" change={view.change90} days={90} />
        </div>
      </Card>
      <Card>
        <ul className="divide-y divide-line">
          <MetricRow box={<StatBox value={d.trend != null ? fmtKg(d.trend) : '–'} unit="kg" />} title="Güncel trend kilo">
            Günlük su ve sindirim dalgalanmaları süzüldükten sonraki tahmini kilon.
          </MetricRow>
          <MetricRow box={<StatBox value={d.implied != null ? fmtKg(d.implied) : '–'} unit="kg" />} title="Tahmini gerçek kilo">
            {water != null
              ? `Kümülatif enerji açığına göre teorik kilo. Son tartın bundan ${fmtSignedKg(water)} kg farklı; fark çoğunlukla su ve glikojen.`
              : 'Kümülatif enerji açığına göre hesaplanan teorik kilo; tartıyla arasındaki fark su tutumunu gösterir.'}
          </MetricRow>
          <MetricRow
            box={<StatBox value={rate != null ? fmtSignedKg(rate, 2) : '–'} unit="kg/hafta" muted={rate == null} />}
            title="Haftalık kilo değişimi"
          >
            {rate != null
              ? `Son 3 haftanın ortalama trend hızı${ratePct != null ? `: haftada vücut ağırlığının ${fmtPctPoss(Math.abs(ratePct), 2)} kadar ${rate < 0 ? 'kayıp' : 'artış'}` : ''}.`
              : 'Son 3 haftanın ortalama hızı; en az iki haftalık tartı gerekiyor.'}
          </MetricRow>
          <MetricRow
            box={<StatBox value={deficit != null ? fmtKcal(Math.abs(deficit)) : '–'} unit="kcal/gün" muted={deficit == null} />}
            title={deficit != null && deficit < 0 ? 'Enerji fazlası' : 'Enerji açığı'}
          >
            Son 3 haftadaki kilo değişim hızının günlük kalori karşılığı (1 kg ≈ 7.700 kcal).
          </MetricRow>
          <MetricRow box={<StatBox value={proj ? fmtKg(proj.kg) : '–'} unit="kg" muted={!proj} />} title="30 günlük tahmin">
            {proj ? `Bu hızla devam edersen ${formatDayMonth(proj.date)} tarihindeki tahmini trend kilon.` : 'Hız hesaplanınca 30 gün sonraki tahmini kilo görünür.'}
          </MetricRow>
        </ul>
      </Card>
    </section>
  );
}

function TdeeSection({ view, plan }: { view: DerivedView; plan: PlanEntry[] }) {
  const d = view.result.today;
  const conf = d.confidence;
  const startTdee = view.result.days[0]?.tdeeFormula ?? d.tdee;
  const diff = d.tdee - startTdee;
  const calLeft = view.result.calibrationDaysLeft;
  const status =
    d.phase === 'calibrating'
      ? `Kalibrasyon: ilk ${ENGINE_DEFAULTS.calibrationDays} gün başlangıç formülü kullanılır; ${calLeft} gün sonra verilerinle güncellenmeye başlar.`
      : d.phase === 'paused'
        ? `Güncelleme duraklatıldı: son 14 günde ${conf.weighIns} tartı ve ${Math.round(conf.intakeDays)} gün kalori var. Veri gelince kendiliğinden devam eder.`
        : `Son 14–21 günün verisiyle güncelleniyor: ${conf.weighIns} tartı, ${Math.round(conf.intakeDays)} gün kalori.`;
  return (
    <Card
      title="Adaptif TDEE"
      aside={
        d.phase === 'paused' ? (
          <span className="inline-flex items-center gap-1">
            <PauseCircle size={14} aria-hidden="true" /> Duraklatıldı
          </span>
        ) : undefined
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="num text-[38px] font-semibold leading-none text-ink">
            {fmtKcal(d.tdee)}
            <span className="ml-1 text-[15px] font-medium text-ink-2">kcal/gün</span>
          </p>
          <p className="mt-2 text-[13.5px] text-ink-2">
            Başlangıca göre <span className="num font-semibold text-ink">{fmtSignedKcal(diff)} kcal</span>
            <span className="block text-[12.5px] text-ink-3">başlangıç formülü {fmtKcal(startTdee)} kcal</span>
          </p>
        </div>
        <div className="flex flex-col items-center">
          <ConfidenceGauge score={conf.score} level={conf.level} />
          <p className="-mt-0.5 text-[13px] text-ink-2">
            Güven: <span className="font-semibold text-ink">{CONFIDENCE_LABEL[conf.level]}</span>
          </p>
        </div>
      </div>
      <div className="mt-3">
        <TdeeChart days={view.result.days} plan={plan} height={140} />
      </div>
      <p className="mt-2 text-[13px] text-ink-2">{status}</p>
      {view.plan && view.nextCheckIn && (
        <p className="mt-1 text-[13px] text-ink-2">
          Hedeflerde kullanılan TDEE <span className="num font-semibold text-ink">{fmtKcal(view.plan.tdee)} kcal</span>; sonraki check-in{' '}
          {formatWithWeekday(view.nextCheckIn)} ({relativeDay(view.nextCheckIn, view.today)}).
        </p>
      )}
    </Card>
  );
}

export function TrackPage() {
  const { state, view, today } = useView();
  if (!view) return null;
  const hasBf = view.result.days.filter((d) => d.bodyFat != null).length >= 2;
  const camera = prefersCameraOption();
  const todayBf = [...view.result.days].reverse().find((d) => d.bodyFat != null)?.bodyFat ?? null;
  const todayLog = view.todayLog;
  const todaySummary = [
    todayLog?.weightKg != null ? `tartı ${fmtKg(todayLog.weightKg)} kg` : 'tartı yok',
    todayLog?.nutrition?.status === 'skipped'
      ? 'kalori eksik sayıldı'
      : todayLog?.nutrition?.calories != null
        ? `${fmtKcal(todayLog.nutrition.calories)} kcal`
        : 'kalori yok',
  ].join(', ');

  return (
    <div>
      <PageHeader title="Takip ve analiz" subtitle="Trend kilo, tahmini gerçek kilo ve adaptif TDEE. Yeni veri girdiğinde tüm kartlar anında güncellenir." />
      <div className="lg:columns-2 lg:gap-4 [&>*]:mb-4 [&>*]:break-inside-avoid">
        <WeightTrendSection view={view} />
        <InsightsSection view={view} />
        <TdeeSection view={view} plan={state.plan} />
        <NutritionLogCard view={view} state={state} today={today} />
        <section aria-labelledby="src-title" className="space-y-3">
          <h2 id="src-title" className="text-[21px] font-semibold text-ink">
            Veri kaynakları
          </h2>
          <button
            type="button"
            onClick={() => openSheet('entry', today)}
            className="flex w-full items-center gap-3.5 rounded-[22px] bg-panel p-4 text-left transition-colors hover:bg-raised"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-lavender-soft text-lavender">
              <Database size={22} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-semibold text-ink">Tartı ve makrolar</span>
              <span className="block text-[13px] text-ink-2">Verileri yönet ya da ekle. Bugün: {todaySummary}.</span>
            </span>
            <span className="flex items-center gap-1 text-ink-2">
              <Plus size={18} aria-hidden="true" />
              <ChevronRight size={18} aria-hidden="true" />
            </span>
          </button>
          <div className="rounded-[22px] bg-panel p-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-lavender-soft text-lavender">
                <Camera size={22} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold text-ink">İlerleme fotoğrafı</span>
                <span className="block text-[13px] text-ink-2">
                  Bugüne eklenir; trend kilon{todayBf ? `, yağ oranın (%${fmtKg(todayBf)})` : ''} ve ölçülerinle eşlenir.
                </span>
              </span>
              {!camera && (
                <PhotoAddButton date={today} variant="pill" onAdded={(refs) => openPhoto(refs[0].id)}>
                  Ekle
                </PhotoAddButton>
              )}
            </div>
            {camera && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <PhotoAddButton date={today} variant="pill" source="camera" onAdded={(refs) => openPhoto(refs[0].id)}>
                  Kamera
                </PhotoAddButton>
                <PhotoAddButton date={today} variant="pill" onAdded={(refs) => openPhoto(refs[0].id)}>
                  Galeri
                </PhotoAddButton>
              </div>
            )}
          </div>
        </section>
        {hasBf && (
          <Card title="Yağ oranı geçmişi" subtitle="Mezura ölçülerinden (US Navy yöntemi)">
            <BodyFatChart days={view.result.days} height={170} />
          </Card>
        )}
        <ProgressLog state={state} result={view.result} />
      </div>
    </div>
  );
}
