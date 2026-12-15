export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const boxSize = size === 'sm' ? 'size-6' : 'size-7';

  return (
    <span className="inline-flex items-center gap-2 select-none">
      <span
        className={`inline-flex ${boxSize} shrink-0 items-center justify-center rounded-soft bg-ink text-text-inverse`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="size-4" fill="none">
          <path
            d="M12 3.25L14.65 9.35L20.75 12L14.65 14.65L12 20.75L9.35 14.65L3.25 12L9.35 9.35L12 3.25Z"
            fill="currentColor"
          />
        </svg>
      </span>
      <span className="type-label text-text-1">Sidequest</span>
    </span>
  );
}
