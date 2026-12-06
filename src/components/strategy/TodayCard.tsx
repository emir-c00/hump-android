import { PenLine, Plus } from 'lucide-react';
import type { DerivedView } from '../../lib/derive';
import { openSheet } from '../../store/store';
import { formatDayMonth, WEEKDAYS_LONG, weekday } from '../../lib/date';
import { fmtKcal } from '../../lib/format';
import { Button, Card, KeyGlyph } from '../ui/primitives';
import { KCAL_PILL, MACRO_COLOR } from './macroColors';

interface Row {
  key: 'kcal' | 'protein' | 'fat' | 'carbs';
  label: string;
  unit: string;
  target: number;
  eaten: number | null;
  color: string;
}

function ProgressRow({ row }: { row: Row }) {
  const pct = row.eaten != null && row.target > 0 ? (row.eaten / row.target) * 100 : 0;
  const over = row.eaten != null ? row.eaten - row.target : null;
  const fmt = (n: number) => (row.key === 'kcal' ? fmtKcal(n) : String(Math.round(n)));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[13.5px]">
        <span className="inline-flex items-center gap-1.5 text-ink-2">
          <KeyGlyph kind="square" color={row.color} />
          {row.label}
        </span>
        <span className="num text-ink">
          <span className="font-semibold">{row.eaten != null ? fmt(row.eaten) : '–'}</span>
          <span className="text-ink-3">
            {' '}
            / {fmt(row.target)} {row.unit}
          </span>
          {over != null && over > 0 && Math.round(over) > 0 && <span className="ml-1 text-ink-2">(+{fmt(over)})</span>}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`${row.label}: ${row.eaten != null ? fmt(row.eaten) : 'girilmedi'} / ${fmt(row.target)} ${row.unit}`}
        aria-valuemin={0}
        aria-valuemax={Math.round(row.target)}
        aria-valuenow={Math.round(row.eaten ?? 0)}
        className="mt-1 h-2 w-full overflow-hidden rounded-full bg-hover"
      >
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: row.color }} />
      </div>
    </div>
  );
}

/**
 * Bugünün planı ve gerçekte yenen: kalori ve makrolar. Girilen değer planla karşılaştırılır ama
 * yargılanmaz; sonraki günlerin hedefi buna göre değişmez.
 */
export function TodayCard({ view, today }: { view: DerivedView; today: string }) {
  const plan = view.targets;
  if (!plan) return null;
  const n = view.todayLog?.nutrition;
  const skipped = n?.status === 'skipped';
  const eaten = n && !skipped ? n : null;
  const kcal = eaten?.calories ?? null;
  const rows: Row[] = [
    { key: 'kcal', label: 'Kalori', unit: 'kcal', target: plan.calories, eaten: kcal, color: KCAL_PILL },
    { key: 'protein', label: 'Protein', unit: 'g', target: plan.protein, eaten: eaten?.protein ?? null, color: MACRO_COLOR.protein },
    { key: 'fat', label: 'Yağ', unit: 'g', target: plan.fat, eaten: eaten?.fat ?? null, color: MACRO_COLOR.fat },
    { key: 'carbs', label: 'Karbonhidrat', unit: 'g', target: plan.carbs, eaten: eaten?.carbs ?? null, color: MACRO_COLOR.carbs },
  ];
  const diff = kcal != null ? kcal - plan.calories : null;
  const status = skipped
    ? 'Bugün eksik sayıldı; hesaba katılmıyor.'
    : diff == null
      ? 'Henüz girilmedi. Gün içinde güncelleyebilirsin; gün bitince toplam tam olsun.'
      : diff < 0
        ? `Kalan ${fmtKcal(-diff)} kcal${eaten?.status === 'estimated' ? ' (tahmini giriş)' : ''}.`
        : diff > 0
          ? `Plandan ${fmtKcal(diff)} kcal fazla${eaten?.status === 'estimated' ? ' (tahmini giriş)' : ''}. Sorun değil; yarının hedefi değişmez.`
          : 'Tam plan kadar.';
  const logged = !!n;

  return (
    <Card
      title="Bugün"
      subtitle={`${WEEKDAYS_LONG[weekday(today)]} ${formatDayMonth(today)}${plan.kind === 'high' ? ', yüksek gün' : ''}`}
    >
      <div className="space-y-2.5">
        {rows.map((r) => (
          <ProgressRow key={r.key} row={r} />
        ))}
      </div>
      <p className="mt-3 text-[13.5px] text-ink-2">{status}</p>
      <div className="mt-3">
        <Button variant={logged ? 'secondary' : 'primary'} className="w-full" onClick={() => openSheet('entry', today, 'nutrition')}>
          {logged ? <PenLine size={17} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
          {logged ? 'Bugünün kaydını düzenle' : 'Makrolarımı gir'}
        </Button>
      </div>
    </Card>
  );
}
