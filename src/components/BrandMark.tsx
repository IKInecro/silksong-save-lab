export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="brand-crest" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e0565b" />
          <stop offset="0.55" stopColor="#a8323f" />
          <stop offset="1" stopColor="#5d1b2a" />
        </linearGradient>
        <linearGradient id="brand-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f7e3b4" />
          <stop offset="1" stopColor="#c9973f" />
        </linearGradient>
      </defs>
      <path
        d="M32 3.5 57 17.5v22.8c0 10.7-11.3 17.4-25 21.2C18.3 57.7 7 51 7 40.3V17.5L32 3.5Z"
        fill="url(#brand-crest)"
        stroke="url(#brand-gold)"
        strokeWidth="1.6"
      />
      <path
        d="M32 3.5 57 17.5v6L32 10.2 7 23.5v-6L32 3.5Z"
        fill="#000"
        opacity="0.18"
      />
      <path
        d="M32 11v9M32 42v11"
        stroke="url(#brand-gold)"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.9"
      />
      <path
        d="M18 32.5c4.2-7.4 8.6-7.4 12.8-0.6 4.2 6.8 8.6 6.8 14.2-1.2"
        fill="none"
        stroke="#f8ecd2"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="32" cy="24.5" r="2.6" fill="#f7e3b4" />
    </svg>
  );
}
