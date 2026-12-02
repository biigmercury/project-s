export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <rect width="32" height="32" rx="10" fill="var(--color-lime)" />
      <path
        d="M9 21.5c2.2-6.6 4.3-10 6.9-10 2.4 0 2.6 3.6 4.1 3.6 1 0 1.8-1.1 3-3.6"
        fill="none"
        stroke="var(--color-on-lime)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
