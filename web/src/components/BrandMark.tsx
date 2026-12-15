export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const boxSize = size === 'sm' ? 'h-6 w-6 rounded-[7px]' : 'h-7 w-7 rounded-[8px]';
  const textSize = size === 'sm' ? 'text-[14px]' : 'text-[15px]';

  return (
    <span className="inline-flex items-center gap-2 select-none">
      <span
        className={`inline-flex ${boxSize} items-center justify-center bg-[#111315] text-white shrink-0`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none">
          <path
            d="M12 3.25L14.65 9.35L20.75 12L14.65 14.65L12 20.75L9.35 14.65L3.25 12L9.35 9.35L12 3.25Z"
            fill="#1D85FF"
          />
          <circle cx="12" cy="12" r="2.1" fill="#FFFFFF" />
        </svg>
      </span>
      <span className={`${textSize} font-semibold tracking-[-0.025em] text-[#111315]`}>
        Sidequest
      </span>
    </span>
  );
}
