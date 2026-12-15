import { Settings } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { BrandMark } from './BrandMark';
import { CreditPill } from './CreditPill';
import { ReconnectBanner } from './ReconnectBanner';
import { useSession } from '../context/SessionContext';

export type FeedTabKey = 'for_you' | 'saved' | 'applied';

export interface FeedTabCounts {
  forYou: number;
  saved: number;
  applied: number;
}

interface AppNavbarProps {
  activeTab?: FeedTabKey;
  counts?: FeedTabCounts;
  onSelectTab?: (tab: FeedTabKey) => void;
  showTabs?: boolean;
}

const TAB_ITEMS: Array<{ key: FeedTabKey; label: string; countKey: keyof FeedTabCounts }> = [
  { key: 'for_you', label: 'For You', countKey: 'forYou' },
  { key: 'saved', label: 'Saved', countKey: 'saved' },
  { key: 'applied', label: 'Applied', countKey: 'applied' },
];

export function AppNavbar({
  activeTab,
  counts,
  onSelectTab,
  showTabs = true,
}: AppNavbarProps) {
  const { account, usage } = useSession();
  const location = useLocation();
  const isSettings = location.pathname === '/settings';

  const renderTab = (item: (typeof TAB_ITEMS)[number], compact = false) => {
    const isActive = activeTab === item.key;
    const countVal = counts ? counts[item.countKey] : undefined;
    const classes = [
      'inline-flex items-center justify-center gap-1.5 rounded-full transition-colors cursor-pointer sq-focus',
      compact ? 'flex-1 px-2.5 py-1.5 text-[12.5px]' : 'px-3.5 py-1.5 text-[13px]',
      isActive
        ? 'bg-white text-[#111315] font-medium shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
        : 'text-[#6B7280] hover:text-[#111315] font-medium',
    ].join(' ');

    const inner = (
      <>
        <span>{item.label}</span>
        {countVal !== undefined && (
          <span
            className={`rounded-full px-1.5 py-0.25 text-[11px] tabular-nums ${
              isActive
                ? 'bg-[#EFF6FF] text-[#1D6FE2]'
                : 'bg-[#EAECEF]/80 text-[#6B7280]'
            }`}
          >
            {countVal}
          </span>
        )}
      </>
    );

    if (onSelectTab) {
      return (
        <button
          key={item.key}
          type="button"
          onClick={() => onSelectTab(item.key)}
          aria-current={isActive ? 'page' : undefined}
          className={classes}
        >
          {inner}
        </button>
      );
    }

    return (
      <Link key={item.key} to={`/feed?tab=${item.key}`} className={classes}>
        {inner}
      </Link>
    );
  };

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-[#EAECEF] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1080px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/feed" className="shrink-0 sq-focus rounded-md">
            <BrandMark />
          </Link>

          {showTabs && (
            <nav
              aria-label="Feed views"
              className="hidden md:inline-flex items-center rounded-full border border-[#EAECEF] bg-[#F5F6F8] p-1"
            >
              {TAB_ITEMS.map((item) => renderTab(item))}
            </nav>
          )}

          <div className="flex items-center gap-2 sm:gap-2.5">
            <CreditPill usage={usage} />
            <Link
              to="/settings"
              aria-label="Settings"
              className={`inline-flex items-center gap-1.5 rounded-[10px] border px-3 py-1.5 text-[13px] font-medium transition-colors sq-focus ${
                isSettings
                  ? 'border-[#111315] bg-[#111315] text-white'
                  : 'border-[#EAECEF] bg-white text-[#374151] hover:border-[#D5D9E0] hover:text-[#111315]'
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Settings</span>
            </Link>
          </div>
        </div>

        {showTabs && (
          <div className="border-t border-[#EAECEF] bg-white px-4 py-2 md:hidden">
            <nav
              aria-label="Feed views mobile"
              className="flex w-full items-center rounded-full border border-[#EAECEF] bg-[#F5F6F8] p-1"
            >
              {TAB_ITEMS.map((item) => renderTab(item, true))}
            </nav>
          </div>
        )}
      </header>

      <ReconnectBanner show={Boolean(account?.needsReconnect)} />
    </>
  );
}
