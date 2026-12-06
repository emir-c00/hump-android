import { useState } from 'react';
import { ChevronDown, ExternalLink } from 'lucide-react';
import type { CalcLine, SourceId } from '../../lib/explain';
import { SOURCES } from '../../lib/explain';
import { cx } from './primitives';

/** Hesap dökümü: her satırda adım, formül ve sonuç */
export function CalcList({ lines, title = 'Hesap dökümü', defaultOpen = true, sources }: {
  lines: CalcLine[];
  title?: string;
  defaultOpen?: boolean;
  sources?: SourceId[];
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-2xl bg-raised">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
      >
        <span className="text-[14px] font-medium text-ink">{title}</span>
        <ChevronDown size={18} aria-hidden="true" className={cx('text-ink-3 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="border-t border-line px-3.5 pb-3 pt-1">
          <ol className="divide-y divide-line">
            {lines.map((l, i) => (
              <li key={`${l.label}-${i}`} className="py-2">
                <div className="flex items-baseline justify-between gap-3">
                  <span className={cx('text-[13.5px]', l.strong ? 'font-semibold text-ink' : 'text-ink-2')}>{l.label}</span>
                  <span className={cx('num shrink-0 text-right', l.strong ? 'text-[17px] font-semibold text-ink' : 'text-[15px] text-ink')}>
                    {l.result}
                  </span>
                </div>
                <p className="num mt-0.5 text-[13px] leading-snug text-ink-3">{l.expr}</p>
              </li>
            ))}
          </ol>
          {sources && sources.length > 0 && (
            <p className="mt-1.5 text-[12.5px] leading-snug text-ink-3">Kaynak: {sources.map((id) => SOURCES[id].short).join('; ')}</p>
          )}
        </div>
      )}
    </div>
  );
}

/** Kaynakça: kısa ad, ne için kullanıldığı, tam künye */
export function SourceList({ ids }: { ids: SourceId[] }) {
  return (
    <ul className="space-y-3">
      {ids.map((id) => {
        const s = SOURCES[id];
        return (
          <li key={id}>
            <p className="text-[14px] font-medium text-ink">{s.short}</p>
            <p className="text-[13px] text-ink-2">{s.use}</p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-ink-3">
              {s.full}
              {s.url && (
                <>
                  {' '}
                  <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-ink-2 underline underline-offset-2 hover:text-ink">
                    Bağlantı <ExternalLink size={12} aria-hidden="true" />
                  </a>
                </>
              )}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
