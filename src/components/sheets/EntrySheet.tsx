import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, formatWithWeekday, isValidISODate, relativeDay } from '../../lib/date';
import { DayEditor } from '../log/DayEditor';
import { Sheet } from '../ui/Sheet';
import { IconButton } from '../ui/primitives';

/** Hızlı giriş: tarih seçimi + tartı/etiket, kalori/makro, eksik say ve haftalık mezura */
export function EntrySheet({
  open,
  date,
  focus,
  today,
  onClose,
}: {
  open: boolean;
  date?: string;
  focus?: 'nutrition';
  today: string;
  onClose: () => void;
}) {
  const [day, setDay] = useState(date ?? today);
  useEffect(() => {
    if (open) setDay(date && date <= today ? date : today);
  }, [open, date, today]);
  return (
    <Sheet open={open} onClose={onClose} title="Tartı ve makrolar">
      <div className="mb-4 flex items-center gap-2">
        <IconButton label="Önceki gün" onClick={() => setDay((d) => addDays(d, -1))}>
          <ChevronLeft size={20} />
        </IconButton>
        <label className="flex-1">
          <span className="sr-only">Tarih</span>
          <input
            type="date"
            value={day}
            max={today}
            onChange={(e) => isValidISODate(e.target.value) && e.target.value <= today && setDay(e.target.value)}
            className="num h-11 w-full rounded-xl border border-line bg-raised px-3 text-[15px] text-ink focus:border-lavender/70 focus:outline-none"
          />
        </label>
        <IconButton label="Sonraki gün" onClick={() => setDay((d) => (d < today ? addDays(d, 1) : d))}>
          <ChevronRight size={20} />
        </IconButton>
      </div>
      <p className="-mt-2 mb-4 text-[13px] text-ink-2">
        {formatWithWeekday(day)} ({relativeDay(day, today)}). Kayıt kaydedildiği anda tüm kartlar ve grafikler güncellenir.
      </p>
      <DayEditor date={day} focus={focus} />
    </Sheet>
  );
}
