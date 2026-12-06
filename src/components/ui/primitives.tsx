import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

export function Card({
  title,
  subtitle,
  aside,
  children,
  className,
  id,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cx('scroll-mt-20 rounded-[22px] bg-panel p-4 sm:p-5', className)}>
      {(title || aside) && (
        <header className="mb-3.5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-[19px] font-semibold leading-tight text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[13.5px] text-ink-2">{subtitle}</p>}
          </div>
          {aside && <div className="shrink-0 text-[13px] text-ink-2">{aside}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

/** Sekme başlığı: büyük başlık + kısa açıklama */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 mt-1">
      <h1 className="text-[30px] font-semibold leading-[1.1] text-ink">{title}</h1>
      {subtitle && <p className="mt-1 max-w-[62ch] text-[14.5px] text-ink-2">{subtitle}</p>}
      {actions && <div className="mt-3.5 flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors disabled:opacity-45',
        size === 'md' ? 'h-11 px-5 text-[15px]' : 'h-9 px-3.5 text-[14px]',
        variant === 'primary' && 'bg-lavender text-on-lavender hover:bg-lavender-strong',
        variant === 'secondary' && 'bg-raised text-ink hover:bg-hover',
        variant === 'ghost' && 'text-ink-2 hover:bg-raised hover:text-ink',
        variant === 'danger' && 'border border-critical/40 text-[#f08a8b] hover:bg-critical/10',
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Koyu gri hap düğme (MacroFactor'daki "Yeni program", "Hedefi düzenle" gibi) */
export function PillButton({
  icon,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon?: ReactNode }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-raised px-3.5 text-[14px] font-medium text-ink transition-colors hover:bg-hover disabled:opacity-45',
        className,
      )}
    >
      {icon && <span className="text-ink-2">{icon}</span>}
      {children}
    </button>
  );
}

export function IconButton({ label, children, onClick, className }: { label: string; children: ReactNode; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx('inline-flex h-10 w-10 items-center justify-center rounded-full text-ink-2 hover:bg-raised hover:text-ink', className)}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  size = 'md',
}: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex w-full gap-1 rounded-full bg-raised p-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cx(
              'flex-1 rounded-full px-2 font-medium transition-colors',
              size === 'md' ? 'h-9 text-[14px]' : 'h-8 text-[13px]',
              active ? 'bg-ink text-night' : 'text-ink-2 hover:text-ink',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Chip({
  active,
  onClick,
  children,
  disabled,
  label,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[14px] transition-colors disabled:opacity-40',
        active ? 'border-lavender/70 bg-lavender-soft text-ink' : 'border-line text-ink-2 hover:border-line-strong hover:text-ink',
      )}
    >
      {children}
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={cx('flex items-start justify-between gap-4', disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer')}>
      <span>
        <span className="block text-[15px] text-ink">{label}</span>
        {description && <span className="mt-0.5 block text-[13px] text-ink-2">{description}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="h-7 w-12 rounded-full bg-hover transition-colors peer-checked:bg-lavender peer-focus-visible:outline-2 peer-focus-visible:outline-lavender" />
        <span className="absolute left-1 top-1 h-5 w-5 rounded-full bg-ink transition-transform peer-checked:translate-x-5 peer-checked:bg-on-lavender" />
      </span>
    </label>
  );
}

/** İlerleme çubuğu: iz, aynı tonun açık adımı */
export function Meter({ value, max = 100, label }: { value: number; max?: number; label: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      className="h-2.5 w-full overflow-hidden rounded-full bg-lavender-soft"
    >
      <div className="h-full rounded-full bg-lavender" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Koyu gri kare kutu: büyük beyaz değer + birim */
export function StatBox({ value, unit, muted, className }: { value: ReactNode; unit?: ReactNode; muted?: boolean; className?: string }) {
  return (
    <div className={cx('flex min-h-[64px] w-[88px] shrink-0 flex-col items-center justify-center rounded-2xl bg-raised px-1.5 text-center', className)}>
      <span className={cx('num text-[22px] font-semibold leading-none', muted ? 'text-ink-3' : 'text-ink')}>{value}</span>
      {unit && <span className="mt-1 text-[12px] leading-none text-ink-2">{unit}</span>}
    </div>
  );
}

/** Grafik lejantı ve kartlar için seri anahtarları */
export function KeyGlyph({
  kind,
  color,
}: {
  kind: 'dot' | 'ring' | 'line' | 'dash' | 'bar' | 'step' | 'hollow' | 'square';
  color: string;
}) {
  if (kind === 'dot')
    return (
      <svg width="14" height="14" aria-hidden="true">
        <circle cx="7" cy="7" r="4" fill={color} />
      </svg>
    );
  if (kind === 'square')
    return (
      <svg width="12" height="12" aria-hidden="true">
        <rect x="1" y="1" width="10" height="10" rx="3" fill={color} />
      </svg>
    );
  if (kind === 'ring')
    return (
      <svg width="14" height="14" aria-hidden="true">
        <circle cx="7" cy="7" r="5.5" fill="none" stroke={color} strokeWidth="1.5" />
        <circle cx="7" cy="7" r="2.5" fill={color} />
      </svg>
    );
  if (kind === 'hollow')
    return (
      <svg width="22" height="14" aria-hidden="true">
        <line x1="1" y1="7" x2="21" y2="7" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="11" cy="7" r="3.6" fill="#141416" stroke={color} strokeWidth="2" />
      </svg>
    );
  if (kind === 'bar')
    return (
      <svg width="12" height="14" aria-hidden="true">
        <rect x="2" y="2" width="8" height="12" rx="2" fill={color} />
      </svg>
    );
  if (kind === 'step')
    return (
      <svg width="18" height="14" aria-hidden="true">
        <path d="M1 10 H8 V4 H17" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  return (
    <svg width="18" height="14" aria-hidden="true">
      <line
        x1="1"
        y1="7"
        x2="17"
        y2="7"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={kind === 'dash' ? '4 3' : undefined}
      />
    </svg>
  );
}

export function Legend({ items }: { items: { label: string; kind: Parameters<typeof KeyGlyph>[0]['kind']; color: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-ink-2">
      {items.map((i) => (
        <li key={i.label} className="inline-flex items-center gap-1.5">
          <KeyGlyph kind={i.kind} color={i.color} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

export function InfoNote({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-2xl bg-raised px-3 py-2.5 text-[13px] leading-snug text-ink-2">
      {icon && <span className="mt-0.5 shrink-0 text-ink-3">{icon}</span>}
      <span>{children}</span>
    </p>
  );
}

export function SubHeading({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <h3 className="text-[15px] font-semibold text-ink">{children}</h3>
      {aside && <span className="text-[13px] text-ink-2">{aside}</span>}
    </div>
  );
}
