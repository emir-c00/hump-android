import { ImageOff } from 'lucide-react';
import type { PhotoRef } from '../../types';
import { usePhotoUrl } from '../../lib/photos';
import { POSE_LABEL } from '../../lib/progressLog';
import { cx } from '../ui/primitives';

/** Küçük önizleme; dokununca görüntüleyici açılır */
export function PhotoThumb({
  photo,
  onOpen,
  label,
  className,
  showPose = true,
}: {
  photo: PhotoRef;
  onOpen: () => void;
  /** Ekran okuyucu için açıklama */
  label: string;
  className?: string;
  showPose?: boolean;
}) {
  const url = usePhotoUrl(photo.id, 'thumb');
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={label}
      className={cx('relative block overflow-hidden rounded-xl bg-raised', className)}
      style={{ aspectRatio: '3 / 4' }}
    >
      {url && url !== 'missing' ? (
        <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" draggable={false} />
      ) : url === 'missing' ? (
        <span className="flex h-full w-full flex-col items-center justify-center gap-1 px-1 text-center text-[11px] leading-tight text-ink-3">
          <ImageOff size={16} aria-hidden="true" />
          Bu cihazda yok
        </span>
      ) : (
        <span className="block h-full w-full animate-pulse bg-hover motion-reduce:animate-none" />
      )}
      {showPose && (
        <span className="absolute bottom-1 left-1 rounded-md bg-black/70 px-1.5 py-[2px] text-[11px] font-medium leading-none text-ink">
          {POSE_LABEL[photo.pose]}
        </span>
      )}
    </button>
  );
}
