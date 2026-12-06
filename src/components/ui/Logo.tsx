/** Hump işareti: deve hörgücü; aynı zamanda yükselip inen bir kilo eğrisi */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="15" fill="#1f1f23" />
      <g transform="translate(32 32.5) scale(0.106) translate(-256 -269)">
        <path d="M72 372 C112 372 134 300 172 238 C208 180 240 156 286 156 C350 156 392 236 420 372 Z" fill="#7b56d8" />
        <path d="M72 372 C112 372 134 300 172 238 C208 180 240 156 286 156 C350 156 392 236 420 372" fill="none" stroke="#c6b3ff" strokeWidth="26" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M72 384 H440" stroke="#f4f4f6" strokeWidth="26" strokeLinecap="round" />
      </g>
    </svg>
  );
}
