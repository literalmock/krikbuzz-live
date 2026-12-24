/** The Krikbuzz mark: a cricket ball, with its raised seam and stitches. */
export function BallMark() {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="var(--marigold)" />
      <path
        d="M10.6 2.2v19.6M13.4 2.2v19.6M7.6 5.5l1.6.7M7.2 9l2 .5M7.2 12.6h2M7.2 16.1l2-.5M16.4 5.5l-1.6.7M16.8 9l-2 .5M16.8 12.6h-2M16.8 16.1l-2-.5"
        transform="rotate(32 12 12)"
        fill="none"
        stroke="var(--field)"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BatIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <g transform="rotate(40 8 8)" fill="currentColor">
        <rect x="7.1" y="-0.5" width="1.8" height="5.5" rx="0.9" />
        <path d="M5.4 5.9c0-.8.6-1.4 1.4-1.4h2.4c.8 0 1.4.6 1.4 1.4v8.2c0 1-1.2 1.9-2.6 1.9s-2.6-.9-2.6-1.9Z" />
      </g>
    </svg>
  );
}
