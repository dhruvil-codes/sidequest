import { Link, useLocation } from 'react-router-dom';
import { Icon, Settings } from '@/components/quartz/icon';

import { Button } from '@/components/quartz/ui/button';
import { ButtonGroup } from '@/components/quartz/ui/button-group';
import { useSession } from '../context/SessionContext';
import { BrandMark } from './BrandMark';
import { CreditPill } from './CreditPill';
import { ReconnectBanner } from './ReconnectBanner';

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

    const inner = (
      <>
        <span>{item.label}</span>
        {countVal !== undefined && (
          <span className="type-label-sm data">{countVal}</span>
        )}
      </>
    );

    if (onSelectTab) {
      return (
        <Button
          key={item.key}
          variant="secondary"
          size="sm"
          pressed={isActive}
          onClick={() => onSelectTab(item.key)}
          aria-current={isActive ? 'page' : undefined}
          className={compact ? 'flex-1' : undefined}
        >
          {inner}
        </Button>
      );
    }

    return (
      <Button
        key={item.key}
        variant={isActive ? 'secondary' : 'ghost'}
        size="sm"
        nativeButton={false}
        role="link"
        aria-current={isActive ? 'page' : undefined}
        className={compact ? 'flex-1' : undefined}
        render={<Link to={`/feed?tab=${item.key}`} />}
      >
        {inner}
      </Button>
    );
  };

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-hair bg-page">
        <div className="mx-auto flex h-(--topbar) max-w-(--container) items-center justify-between gap-3 px-(--gutter-sm) sm:px-(--gutter)">
          <Link to="/feed" className="shrink-0 rounded-soft">
            <BrandMark />
          </Link>

          {showTabs && (
            <nav aria-label="Feed views" className="hidden md:flex">
              <ButtonGroup>{TAB_ITEMS.map((item) => renderTab(item))}</ButtonGroup>
            </nav>
          )}

          <div className="flex items-center gap-2">
            <CreditPill usage={usage} />
            <Button
              variant={isSettings ? 'secondary' : 'ghost'}
              size="sm"
              nativeButton={false}
              role="link"
              aria-current={isSettings ? 'page' : undefined}
              render={<Link to="/settings" aria-label="Settings" />}
            >
              <Icon icon={Settings} size={16} />
              <span className="hidden sm:inline">Settings</span>
            </Button>
          </div>
        </div>

        {showTabs && (
          <div className="border-t border-hair bg-page px-(--gutter-sm) py-2 md:hidden">
            <nav aria-label="Feed views mobile" className="flex w-full">
              <ButtonGroup className="w-full">
                {TAB_ITEMS.map((item) => renderTab(item, true))}
              </ButtonGroup>
            </nav>
          </div>
        )}
      </header>

      <ReconnectBanner show={Boolean(account?.needsReconnect)} />
    </>
  );
}
