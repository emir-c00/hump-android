import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Columns2, Trash2, X } from 'lucide-react';
import type { AppState, PhotoPose } from '../../types';
import type { DerivedView } from '../../lib/derive';
import { closePhoto, openPhoto, setState, showToast, usePhotoViewer } from '../../store/store';
import { deletePhotos, isSamplePhoto, usePhotoUrl } from '../../lib/photos';
import { baselineFor, compareStats, photoTimeline, POSE_LABEL, type MatchedStats, type PhotoItem } from '../../lib/progressLog';
import { removePhoto, setPhotoPose } from '../../lib/state';
import { formatShort, formatWithWeekday } from '../../lib/date';
import { fmtKg, fmtSignedKg } from '../../lib/format';
import { Segmented, cx } from '../ui/primitives';

function FullImage({ id, alt }: { id: string; alt: string }) {
  const url = usePhotoUrl(id, 'full');
  if (url === 'missing')
    return <p className="flex h-full items-center justify-center px-6 text-center text-[14px] text-ink-2">Bu fotoğraf bu cihazda bulunamadı (başka cihazdan gelen bir yedekte fotoğraflar yoksa olur).</p>;
  if (!url) return <span className="block h-full w-full animate-pulse bg-raised/50 motion-reduce:animate-none" />;
  return <img src={url} alt={alt} className="h-full w-full select-none object-contain" draggable={false} />;
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] text-ink-3">{label}</p>
      <p className="num truncate text-[18px] font-semibold leading-tight text-ink">{value}</p>
      {note && <p className="truncate text-[11.5px] text-ink-3">{note}</p>}
    </div>
  );
}

function StatsRow({ s }: { s: MatchedStats }) {
  const same = (d: string | undefined) => d === s.date;
  const bfNote = s.bodyFat ? `${s.bodyFat.source === 'manual' ? 'elle' : 'mezura'}${same(s.bodyFat.date) ? '' : `, ${formatShort(s.bodyFat.date)}`}` : 'ölçü yok';
  return (
    <div className="grid grid-cols-4 gap-2">
      <Stat label="Trend" value={s.trend != null ? `${fmtKg(s.trend)}` : '–'} note="kg" />
      <Stat label="Tartı" value={s.scale != null ? fmtKg(s.scale) : '–'} note={s.scale != null ? 'kg, o gün' : 'o gün tartı yok'} />
      <Stat label="Yağ" value={s.bodyFat ? `%${fmtKg(s.bodyFat.value)}` : '–'} note={bfNote} />
      <Stat
        label="Bel"
        value={s.waist ? fmtKg(s.waist.value) : '–'}
        note={s.waist ? `cm${same(s.waist.date) ? '' : `, ${formatShort(s.waist.date)}`}` : 'ölçü yok'}
      />
    </div>
  );
}

function Viewer({ id, items }: { id: string; items: PhotoItem[] }) {
  const index = items.findIndex((p) => p.ref.id === id);
  const item = index >= 0 ? items[index] : null;
  const [compare, setCompare] = useState(false);
  const [baseId, setBaseId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!item) closePhoto();
  }, [item]);

  useEffect(() => {
    setConfirmDelete(false);
    setBaseId(null);
  }, [id]);

  const go = (delta: number) => {
    const next = items[index + delta];
    if (next) openPhoto(next.ref.id);
  };

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closePhoto();
        return;
      }
      // Poz seçicide ok tuşları seçimi değiştirir, fotoğrafı değil
      if ((e.target as HTMLElement | null)?.closest?.('[role="radiogroup"], input, textarea, select')) return;
      if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const earlierSamePose = useMemo(
    () => (item ? items.filter((p) => p.date < item.date && p.ref.pose === item.ref.pose) : []),
    [items, item],
  );
  if (!item) return null;
  const base = compare ? (items.find((p) => p.ref.id === baseId) ?? baselineFor(items, item)) : null;
  const diff = base ? compareStats(base.stats, item.stats) : null;
  const title = formatWithWeekday(item.date);

  const cycleBase = () => {
    const pool = earlierSamePose.length ? earlierSamePose : items.filter((p) => p.date < item.date);
    if (!pool.length || !base) return;
    const i = pool.findIndex((p) => p.ref.id === base.ref.id);
    setBaseId(pool[(i + 1) % pool.length].ref.id);
  };

  const remove = () => {
    const neighbor = items[index + 1] ?? items[index - 1] ?? null;
    setState((s) => removePhoto(s, item.date, item.ref.id));
    void deletePhotos([item.ref.id]);
    showToast('Fotoğraf silindi');
    if (neighbor) openPhoto(neighbor.ref.id);
    else closePhoto();
  };

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label={`İlerleme fotoğrafı: ${title}, ${POSE_LABEL[item.ref.pose]}`}
      tabIndex={-1}
      data-photo-viewer=""
      className="fixed inset-0 z-[70] flex flex-col bg-night focus:outline-none"
    >
      <header className="safe-top flex items-center justify-between gap-2 px-2">
        <button type="button" onClick={closePhoto} aria-label="Kapat" className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-raised">
          <X size={22} />
        </button>
        <div className="min-w-0 text-center">
          <p className="truncate text-[15px] font-semibold text-ink">{title}</p>
          <p className="num text-[12.5px] text-ink-2">
            {POSE_LABEL[item.ref.pose]}, {index + 1} / {items.length}
            {isSamplePhoto(item.ref.id) ? ', örnek' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCompare((c) => !c)}
          aria-pressed={compare}
          disabled={index === 0 && !compare}
          className={cx(
            'inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors disabled:opacity-40',
            compare ? 'bg-lavender text-on-lavender' : 'bg-raised text-ink hover:bg-hover',
          )}
        >
          <Columns2 size={16} aria-hidden="true" /> Karşılaştır
        </button>
      </header>

      <div
        className="relative min-h-0 flex-1 touch-pan-y"
        onPointerDown={(e) => {
          swipe.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y)) go(dx < 0 ? 1 : -1);
        }}
      >
        {base ? (
          <div className="grid h-full grid-cols-2 gap-1 px-1">
            {[
              { p: base, tag: 'Önce' },
              { p: item, tag: 'Sonra' },
            ].map(({ p, tag }) => (
              <figure key={tag} className="relative h-full min-h-0">
                <FullImage id={p.ref.id} alt={`${tag}: ${formatWithWeekday(p.date)}, ${POSE_LABEL[p.ref.pose]}`} />
                <figcaption className="absolute left-1.5 top-1.5 rounded-lg bg-black/70 px-2 py-1 text-[12px] leading-tight text-ink">
                  {tag}
                  <span className="num block text-ink-2">
                    {formatShort(p.date)}
                    {p.stats.trend != null ? `, ${fmtKg(p.stats.trend)} kg` : ''}
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        ) : (
          <FullImage id={item.ref.id} alt={`${title}, ${POSE_LABEL[item.ref.pose]}`} />
        )}
        {index > 0 && (
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label="Önceki fotoğraf"
            className="absolute left-2 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-ink hover:bg-black/80"
          >
            <ChevronLeft size={22} />
          </button>
        )}
        {index < items.length - 1 && (
          <button
            type="button"
            onClick={() => go(1)}
            aria-label="Sonraki fotoğraf"
            className="absolute right-2 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-ink hover:bg-black/80"
          >
            <ChevronRight size={22} />
          </button>
        )}
      </div>

      <div className="safe-bottom rounded-t-[22px] border-t border-line bg-panel px-4 pb-3 pt-3">
        {diff && base ? (
          <div className="mb-3">
            <p className="text-[14px] text-ink">
              <span className="num font-semibold">{diff.days} gün</span> içinde:{' '}
              <span className="num">
                trend {diff.trend != null ? `${fmtSignedKg(diff.trend)} kg` : 'bilinmiyor'}
                {diff.bodyFat != null ? `, yağ ${fmtSignedKg(diff.bodyFat)} puan` : ''}
                {diff.waist != null ? `, bel ${fmtSignedKg(diff.waist)} cm` : ''}
              </span>
            </p>
            <button type="button" onClick={cycleBase} className="mt-1 text-[13px] text-lavender underline-offset-2 hover:underline">
              Önceki fotoğraf: {formatShort(base.date)}, {POSE_LABEL[base.ref.pose]}. Başka tarih seç
            </button>
          </div>
        ) : null}
        <StatsRow s={item.stats} />
        <div className="mt-3 flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <Segmented
              label="Poz"
              size="sm"
              value={item.ref.pose}
              onChange={(pose: PhotoPose) => setState((s) => setPhotoPose(s, item.date, item.ref.id, pose))}
              options={(['front', 'side', 'back', 'other'] as PhotoPose[]).map((p) => ({ value: p, label: POSE_LABEL[p] }))}
            />
          </div>
          {confirmDelete ? (
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" onClick={remove} className="h-9 rounded-full bg-critical px-3 text-[13px] font-semibold text-night">
                Sil
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="h-9 rounded-full bg-raised px-3 text-[13px] text-ink">
                Vazgeç
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Fotoğrafı sil"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-raised text-ink-2 hover:text-ink"
            >
              <Trash2 size={17} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Tam ekran fotoğraf görüntüleyici: eşlenmiş kilo, yağ oranı ve ölçüler; önce/sonra karşılaştırma */
export function PhotoViewer({ state, view }: { state: AppState; view: DerivedView }) {
  const id = usePhotoViewer();
  const items = useMemo(() => photoTimeline(state, view.result), [state, view.result]);
  if (!id) return null;
  return <Viewer key="viewer" id={id} items={items} />;
}
