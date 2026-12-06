import { useId, useState, type ReactNode } from 'react';
import { Camera, ImagePlus, Loader2 } from 'lucide-react';
import type { ISODate, PhotoRef } from '../../types';
import { getState, setState, showToast } from '../../store/store';
import { addPhotos, nextPose } from '../../lib/state';
import { newPhotoId, storePhotoFile } from '../../lib/photos';
import { cx } from '../ui/primitives';

/**
 * Fotoğraf seçici: telefonda kamera ya da galeri açılır. Seçilen her görüntü küçültülüp cihaza
 * kaydedilir ve o güne eklenir; pozlar sırayla önerilir (ön, yan, arka).
 * Dosya girişi bir <label> içinde olduğu için iOS'ta da doğrudan dokunuşla açılır.
 */
export function PhotoAddButton({
  date,
  variant = 'tile',
  source = 'library',
  children,
  onAdded,
}: {
  date: ISODate;
  variant?: 'tile' | 'pill';
  /** camera: doğrudan kamerayı açar; library: galeri / dosya seçici */
  source?: 'camera' | 'library';
  children?: ReactNode;
  onAdded?: (refs: PhotoRef[]) => void;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const refs: PhotoRef[] = [];
    let failed = 0;
    for (const file of Array.from(files)) {
      try {
        const pid = newPhotoId();
        await storePhotoFile(file, pid);
        const existing = [...(getState().logs[date]?.photos ?? []), ...refs];
        refs.push({ id: pid, pose: nextPose(existing), addedAt: Date.now() });
      } catch {
        failed++;
      }
    }
    if (refs.length) setState((s) => addPhotos(s, date, refs));
    setBusy(false);
    if (refs.length) showToast(`${refs.length} fotoğraf eklendi${failed ? `, ${failed} dosya açılamadı` : ''}`);
    else showToast('Fotoğraf eklenemedi; JPEG ya da PNG seç', 'error');
    if (refs.length) onAdded?.(refs);
  };

  const size = variant === 'tile' ? 22 : 17;
  const Icon = source === 'camera' ? Camera : ImagePlus;
  const icon = busy ? <Loader2 size={size} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Icon size={size} aria-hidden="true" />;

  return (
    <label
      htmlFor={id}
      className={cx(
        'cursor-pointer transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-lavender',
        variant === 'tile'
          ? 'flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-raised/40 px-2 text-center text-[12.5px] text-ink-2 hover:bg-raised'
          : 'inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-raised px-3.5 text-[14px] font-medium text-ink hover:bg-hover',
        busy && 'pointer-events-none opacity-70',
      )}
      style={variant === 'tile' ? { aspectRatio: '3 / 4' } : undefined}
    >
      {icon}
      <span>{busy ? 'İşleniyor…' : (children ?? (source === 'camera' ? 'Kamerayla çek' : 'Fotoğraf ekle'))}</span>
      <input
        id={id}
        type="file"
        accept="image/*"
        multiple={source === 'library'}
        capture={source === 'camera' ? 'environment' : undefined}
        className="sr-only"
        disabled={busy}
        onChange={(e) => {
          const files = e.target.files;
          void onFiles(files).finally(() => {
            e.target.value = '';
          });
        }}
      />
    </label>
  );
}
