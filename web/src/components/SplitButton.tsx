import { ArrowRight, Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';

interface SplitButtonBaseProps {
  children: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
  fullWidth?: boolean;
  size?: 'md' | 'sm';
  testId?: string;
}

interface SplitButtonLinkProps extends SplitButtonBaseProps {
  href: string;
  onClick?: () => void;
  type?: never;
}

interface SplitButtonActionProps extends SplitButtonBaseProps {
  href?: undefined;
  onClick?: () => void;
  type?: 'button' | 'submit';
}

export type SplitButtonProps = SplitButtonLinkProps | SplitButtonActionProps;

export function SplitButton({
  children,
  href,
  onClick,
  type = 'button',
  loading = false,
  disabled = false,
  className = '',
  fullWidth = false,
  size = 'md',
  testId,
}: SplitButtonProps) {
  const isDisabled = disabled || loading;
  const heightClass = size === 'sm' ? 'h-[40px]' : 'h-[44px]';
  const padClass = size === 'sm' ? 'px-4 text-[13.5px]' : 'px-5 text-[14px]';
  const capWidthClass = size === 'sm' ? 'w-[40px]' : 'w-[44px]';

  const containerClasses = [
    'group inline-flex items-stretch gap-[2px] rounded-[11px] sq-focus transition-opacity',
    fullWidth ? 'w-full' : '',
    isDisabled ? 'opacity-55 cursor-not-allowed pointer-events-none' : 'cursor-pointer',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <>
      <span
        className={`inline-flex ${heightClass} ${padClass} ${
          fullWidth ? 'flex-1 justify-center' : ''
        } items-center rounded-l-[11px] bg-[#141517] font-medium tracking-[-0.01em] text-white transition-colors group-hover:bg-[#23262B]`}
      >
        {children}
      </span>
      <span
        className={`inline-flex ${heightClass} ${capWidthClass} shrink-0 items-center justify-center rounded-r-[11px] bg-[#1D85FF] text-white transition-colors group-hover:bg-[#1472E6]`}
        aria-hidden="true"
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
        )}
      </span>
    </>
  );

  if (href) {
    return (
      <a
        href={href}
        onClick={onClick}
        className={containerClasses}
        aria-disabled={isDisabled || undefined}
        data-testid={testId}
      >
        {content}
      </a>
    );
  }

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={isDisabled}
      className={containerClasses}
      data-testid={testId}
    >
      {content}
    </button>
  );
}
