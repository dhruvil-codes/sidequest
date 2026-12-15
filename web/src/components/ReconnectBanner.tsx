import { AlertCircle, ArrowRight } from 'lucide-react';

export function ReconnectBanner({ show }: { show: boolean }) {
  if (!show) return null;

  return (
    <div
      role="alert"
      data-testid="reconnect-banner"
      className="border-b border-[#F3DC9B] bg-[#FEF9E7]"
    >
      <div className="mx-auto flex max-w-[1080px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-2 text-[13px] text-[#8A5A10]">
          <AlertCircle className="h-4 w-4 shrink-0 text-[#B7791F]" />
          <span>Your Context.dev connection expired. Reconnect to keep syncing.</span>
        </div>
        <a
          href="/auth/context/start"
          className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#141517] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#23262B] sq-focus"
        >
          <span>Reconnect Context.dev</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );
}
