/** Denge işareti: terazi kolu, mor destek; iki kefe trend (açık mor) ve tartı (koyu mor) renginde */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="15" fill="#1f1f23" />
      <path d="M32 19 L32 47" stroke="#9c81f7" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M24 48 H40" stroke="#9c81f7" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M13 22 H51" stroke="#f4f4f6" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M9 33 A8 8 0 0 0 25 33 Z" fill="#c6b3ff" />
      <path d="M39 33 A8 8 0 0 0 55 33 Z" fill="#7b56d8" />
      <path d="M17 22 L11 33 M17 22 L23 33 M47 22 L41 33 M47 22 L53 33" stroke="#a1a1aa" strokeWidth="1.5" />
    </svg>
  );
}
