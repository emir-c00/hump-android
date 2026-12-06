import { CalendarCheck } from 'lucide-react';
import type { AppState } from '../../types';
import type { DerivedView } from '../../lib/derive';
import { performCheckIn } from '../../lib/state';
import { formatDayMonth, formatWithWeekday, relativeDay, WEEK_ORDER, WEEKDAYS_LONG, WEEKDAYS_SHORT } from '../../lib/date';
import { fmtKcal, fmtSignedKcal } from '../../lib/format';
import { CONFIDENCE_LABEL } from '../../lib/labels';
import { setState } from '../../store/store';
import { Sheet } from '../ui/Sheet';
import { Button, Chip, SubHeading } from '../ui/primitives';

/** Haftalık check-in: sıradaki tarih, şimdi yap, check-in günü ve geçmiş */
export function CheckInHubSheet({ open, onClose, state, view, today }: { open: boolean; onClose: () => void; state: AppState; view: DerivedView; today: string }) {
  const past = [...state.checkIns].reverse().slice(0, 8);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Haftalık check-in"
      footer={
        <Button
          variant="primary"
          className="w-full"
          onClick={() => {
            onClose();
            setState((s) => performCheckIn(s, today));
          }}
        >
          <CalendarCheck size={18} aria-hidden="true" /> Şimdi check-in yap
        </Button>
      }
    >
      <p className="text-[14px] text-ink-2">
        Check-in’de o sabahki adaptif TDEE ile gelecek haftanın kalori ve makroları yenilenir. Veri yetersizse TDEE sabit tutulur, hedef yalnızca
        güncel trend kilona göre ayarlanır.
      </p>
      {view.nextCheckIn && (
        <p className="mt-2 text-[14px] text-ink">
          Sıradaki: {formatWithWeekday(view.nextCheckIn)} ({relativeDay(view.nextCheckIn, today)})
        </p>
      )}
      <div className="mt-4">
        <SubHeading>Check-in günü</SubHeading>
        <div className="flex flex-wrap gap-2">
          {WEEK_ORDER.map((d) => (
            <Chip key={d} active={state.checkInDay === d} onClick={() => setState((s) => ({ ...s, checkInDay: d }))}>
              {WEEKDAYS_SHORT[d]}
            </Chip>
          ))}
        </div>
        <p className="mt-2 text-[13px] text-ink-2">Her {WEEKDAYS_LONG[state.checkInDay].toLocaleLowerCase('tr-TR')} otomatik yapılır.</p>
      </div>
      {past.length > 0 && (
        <div className="mt-4">
          <SubHeading>Geçmiş</SubHeading>
          <ul className="divide-y divide-line border-t border-line">
            {past.map((c) => (
              <li key={c.id} className="flex items-baseline justify-between gap-3 py-2.5 text-[14px]">
                <span className="text-ink-2">{formatDayMonth(c.date)}</span>
                <span className="text-right">
                  <span className="num text-ink">
                    {fmtKcal(c.caloriesAfter)} kcal <span className="text-ink-3">({fmtSignedKcal(c.caloriesAfter - c.caloriesBefore)})</span>
                  </span>
                  <span className="block text-[12.5px] text-ink-3">
                    TDEE {fmtKcal(c.tdeeAfter)},{' '}
                    {c.phase === 'calibrating' ? 'kalibrasyon (formül)' : `güven ${CONFIDENCE_LABEL[c.confidence].toLocaleLowerCase('tr-TR')}`}
                    {c.tdeeHeld ? ', TDEE sabit tutuldu' : ''}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Sheet>
  );
}
