import { ArrowRight, CalendarCheck, PauseCircle } from 'lucide-react';
import type { CheckInRecord } from '../../types';
import { formatWithWeekday } from '../../lib/date';
import { fmtKcal, fmtSignedKcal, fmtSignedKg } from '../../lib/format';
import { CONFIDENCE_LABEL } from '../../lib/labels';
import { Sheet } from '../ui/Sheet';
import { Button, InfoNote } from '../ui/primitives';

function Delta({ before, after, unit, format }: { before: number; after: number; unit: string; format: (n: number) => string }) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
      <span className="num text-[16px] text-ink-2">{format(before)}</span>
      <ArrowRight size={14} className="self-center text-ink-3" aria-hidden="true" />
      <span className="num text-[20px] font-semibold text-ink">{format(after)}</span>
      <span className="text-[13px] text-ink-2">{unit}</span>
      {Math.round(after - before) !== 0 && (
        <span className="text-[13px] text-ink-3">({fmtSignedKcal(after - before)})</span>
      )}
    </span>
  );
}

/** Haftalık check-in özeti: eski → yeni TDEE, hedef, makrolar ve haftanın özeti */
export function CheckInSheet({ record, onClose }: { record: CheckInRecord | null; onClose: () => void }) {
  if (!record) return null;
  const r = record;
  return (
    <Sheet
      open
      onClose={onClose}
      title="Haftalık check-in"
      footer={
        <Button variant="primary" className="w-full" onClick={onClose}>
          Tamam
        </Button>
      }
    >
      <p className="mb-4 inline-flex items-center gap-1.5 text-[14px] text-ink-2">
        <CalendarCheck size={16} aria-hidden="true" /> {formatWithWeekday(r.date)}: gelecek haftanın hedefleri güncellendi.
      </p>
      <dl className="space-y-3.5">
        <div>
          <dt className="text-[13px] text-ink-2">Adaptif TDEE</dt>
          <dd>
            <Delta before={r.tdeeBefore} after={r.tdeeAfter} unit="kcal" format={fmtKcal} />
          </dd>
        </div>
        <div>
          <dt className="text-[13px] text-ink-2">Günlük kalori hedefi (haftalık ortalama)</dt>
          <dd>
            <Delta before={r.caloriesBefore} after={r.caloriesAfter} unit="kcal" format={fmtKcal} />
          </dd>
        </div>
        <div>
          <dt className="text-[13px] text-ink-2">Makrolar (protein / karb / yağ)</dt>
          <dd className="num text-[16px] text-ink">
            {r.macrosBefore.protein}/{r.macrosBefore.carbs}/{r.macrosBefore.fat} g
            <ArrowRight size={14} className="mx-1.5 inline text-ink-3" aria-hidden="true" />
            <span className="font-semibold">
              {r.macrosAfter.protein}/{r.macrosAfter.carbs}/{r.macrosAfter.fat} g
            </span>
          </dd>
        </div>
      </dl>
      <div className="mt-4 rounded-2xl bg-raised p-3.5 text-[14px] text-ink-2">
        <p>
          Son 7 günde trend{' '}
          <span className="num font-semibold text-ink">{r.trendChange7 != null ? `${fmtSignedKg(r.trendChange7, 2)} kg` : '–'}</span>
          {r.trendChange7 != null && <> (plan {fmtSignedKg(r.plannedChange7, 2)} kg)</>}.
        </p>
        <p className="mt-1">
          Ortalama alım <span className="num font-semibold text-ink">{r.avgIntake7 != null ? `${fmtKcal(r.avgIntake7)} kcal` : '–'}</span>,{' '}
          {r.loggedDays7}/7 gün kalori, {r.weighIns7} tartı. Güven: <span className="text-ink">{CONFIDENCE_LABEL[r.confidence]}</span>.
        </p>
      </div>
      {r.tdeeHeld && (
        <div className="mt-3">
          <InfoNote icon={<PauseCircle size={16} />}>
            Veri yetersiz olduğu için TDEE güncellenmedi; hedef yalnızca güncel trend kilona göre ayarlandı.
          </InfoNote>
        </div>
      )}
      {r.phase === 'calibrating' && (
        <div className="mt-3">
          <InfoNote>İlk 14 gün kalibrasyon dönemi: TDEE başlangıç formülünden gelir, sonra verilerinle güncellenir.</InfoNote>
        </div>
      )}
      {r.dietBreak && (
        <div className="mt-3">
          <InfoNote>Diyet arasındasın; hedef koruma kalorisinde tutuluyor.</InfoNote>
        </div>
      )}
    </Sheet>
  );
}
