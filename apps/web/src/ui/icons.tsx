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
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path
        d="m13.5 2.5-3 3M10.9 4.1l1 1a1 1 0 0 1 0 1.4L5.6 12.8a2 2 0 0 1-2.4-2.4l6.3-6.3a1 1 0 0 1 1.4 0Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
