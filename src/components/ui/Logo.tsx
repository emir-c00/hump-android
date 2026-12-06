/** Hump işareti: kuma oturmuş, bacakları görünmeyen bir deve; mor → pembe → kehribar gradyan */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="hump-logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a78bfa" />
          <stop offset="0.55" stopColor="#ec4899" />
          <stop offset="1" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="#1f1f23" />
      <g transform="translate(32 32) scale(0.125) translate(-278 -262)">
        <path d="M70 392 H470" stroke="#f4f4f6" strokeOpacity=".35" strokeWidth="18" strokeLinecap="round" />
        <path d="M96 380 C80 330 100 286 146 272 C158 214 198 162 252 160 C304 158 330 214 342 252 C352 272 372 274 382 252 C392 228 388 196 396 172 C402 152 418 142 438 146 L464 155 C477 160 476 179 463 183 L434 190 C421 212 423 240 430 264 C438 300 452 342 454 380 Z M424 148 L420 128 L438 144 Z" fill="url(#hump-logo-g)" />
        <circle cx="442" cy="160" r="9" fill="#1f1f23" />
      </g>
    </svg>
  );
}
