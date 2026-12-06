import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { fmtKcal, parseDecimal, parseKcal, toInputValue } from '../../lib/format';
import { cx } from './primitives';

/**
 * Sayı alanı: metin girdisi + inputMode="decimal" (iOS Türkçe klavyede virgül tuşu çıkar).
 * Değer dışarıda metin olarak tutulur; ayrıştırma parseDecimal/parseKcal ile yapılır.
 */
export function NumberField({
  label,
  value,
  onChange,
  unit,
  placeholder,
  hint,
  error,
  integer,
  disabled,
  compact,
  onEnter,
}: {
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  unit?: string;
  placeholder?: string;
  hint?: ReactNode;
  error?: string | null;
  integer?: boolean;
  disabled?: boolean;
  compact?: boolean;
  onEnter?: () => void;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-ink-2">
        {label}
      </label>
      <div
        className={cx(
          'flex items-center rounded-2xl border bg-raised transition-colors focus-within:border-lavender/70',
          error ? 'border-serious/70' : 'border-line',
          disabled && 'opacity-50',
        )}
      >
        <input
          id={id}
          type="text"
          inputMode={integer ? 'numeric' : 'decimal'}
          autoComplete="off"
          enterKeyHint="done"
          disabled={disabled}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,\s]/g, ''))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onEnter) {
              e.preventDefault();
              onEnter();
            }
          }}
          aria-invalid={!!error}
          aria-describedby={hint || error ? `${id}-hint` : undefined}
          className={cx(
            'num w-full min-w-0 bg-transparent px-3 text-ink placeholder:text-ink-3 focus:outline-none',
            compact ? 'h-11 text-[18px]' : 'h-12 text-[19px]',
          )}
        />
        {unit && <span className="pr-3 text-[14px] text-ink-3">{unit}</span>}
      </div>
      {(hint || error) && (
        <p id={`${id}-hint`} className={cx('mt-1 text-[12.5px]', error ? 'text-serious' : 'text-ink-3')}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-ink-2">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-12 w-full rounded-xl border border-line bg-raised px-3 text-[16px] text-ink focus:border-lavender/70 focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const nfRange = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });

/**
 * Anında uygulanan sayı alanı: metin taslağı yerelde tutulur, geçerli her değer hemen `onCommit` ile
 * gönderilir. Değer dışarıdan değişirse (ör. yağ oranı hesaplayıcıdan) metin de güncellenir.
 */
export function LiveNumber({
  label,
  value,
  onCommit,
  min,
  max,
  unit,
  integer,
  kcal,
  digits = 1,
  allowEmpty,
  hint,
  showRequired,
  placeholder,
  compact,
}: {
  label: ReactNode;
  value: number | null;
  onCommit: (v: number | null) => void;
  min: number;
  max: number;
  unit?: string;
  integer?: boolean;
  /** Binlik ayırıcılı kalori girdisi ("1.500") */
  kcal?: boolean;
  digits?: number;
  allowEmpty?: boolean;
  hint?: ReactNode;
  /** Zorunlu alan boşsa hatayı göster (ilk kurulumda "Planı oluştur"a basıldıktan sonra) */
  showRequired?: boolean;
  placeholder?: string;
  compact?: boolean;
}) {
  const format = (v: number | null) => (v == null ? '' : kcal ? String(Math.round(v)) : toInputValue(v, digits));
  const parse = (t: string) => (kcal ? parseKcal(t) : parseDecimal(t));
  const [text, setText] = useState(() => format(value));
  const committed = useRef<number | null>(value);

  useEffect(() => {
    if (value !== committed.current) {
      committed.current = value;
      const p = parse(text);
      if (p !== value) setText(format(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const parsed = parse(text);
  const empty = !text.trim();
  const valid = empty ? !!allowEmpty : parsed != null && parsed >= min && parsed <= max;
  const rangeText = kcal ? `${fmtKcal(min)}–${fmtKcal(max)}` : `${nfRange.format(min)}–${nfRange.format(max)}`;
  const error = !valid && (!empty || showRequired) ? (empty ? 'Bu alan gerekli' : `${rangeText}${unit ? ` ${unit}` : ''} arası`) : null;

  return (
    <NumberField
      label={label}
      unit={unit}
      integer={integer || kcal}
      value={text}
      placeholder={placeholder}
      compact={compact}
      hint={hint}
      error={error}
      onChange={(t) => {
        setText(t);
        const p = parse(t);
        if (!t.trim()) {
          if (allowEmpty) {
            committed.current = null;
            onCommit(null);
          }
          return;
        }
        if (p != null && p >= min && p <= max) {
          const v = integer || kcal ? Math.round(p) : p;
          committed.current = v;
          onCommit(v);
        }
      }}
    />
  );
}
