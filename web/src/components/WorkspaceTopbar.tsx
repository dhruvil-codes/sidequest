import { Link } from 'react-router-dom';
import { Bookmark, Icon, Launch, Settings } from '@/components/quartz/icon';
import { Button } from '@/components/quartz/ui/button';
import type { BuilderProfileDTO, UsageDTO } from '../../../shared/types';
import { BrandMark } from './BrandMark';
import { CreditPill } from './CreditPill';

export interface WorkspaceTopbarProps {
  profile: BuilderProfileDTO | null;
  usage: UsageDTO | null;
  savedCount: number;
  appliedCount: number;
  canShare?: boolean;
  onOpenShareCard?: () => void;
  onOpenSaved: () => void;
  onOpenMonitors: () => void;
}

export function WorkspaceTopbar({
  profile,
  usage,
  savedCount,
  appliedCount,
  canShare = false,
  onOpenShareCard,
  onOpenSaved,
  onOpenMonitors,
}: WorkspaceTopbarProps) {
  const trackerCount = savedCount + appliedCount;

  return (
    <header className="sticky top-0 z-20 h-14 border-b border-hair bg-page">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to="/"
            className="inline-flex items-center rounded-inner focus-visible:focus-ring"
            aria-label="Sidequest home"
          >
            <BrandMark variant="lockup" size="md" className="hidden sm:inline-block" />
            <BrandMark variant="mark" size="md" className="sm:hidden text-text-1" />
          </Link>
          {profile?.handle && (
            <span className="hidden md:inline-flex items-center gap-2 border-s border-hair ps-3 type-body-sm text-text-2 truncate">
              <span>@{profile.handle.replace(/^@/, '')}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <CreditPill usage={usage} onClick={onOpenMonitors} />

          {onOpenShareCard && (
            <Button
              variant="secondary"
              size="sm"
              disabled={!canShare}
              onClick={onOpenShareCard}
              data-testid="open-share-card"
            >
              <Icon icon={Launch} size={12} />
              <span className="hidden sm:inline">Share card</span>
              <span className="sm:hidden">Share</span>
            </Button>
          )}

          <Button
            variant="secondary"
            size="sm"
            onClick={onOpenSaved}
            data-testid="open-saved-drawer"
          >
            <Icon icon={Bookmark} size={12} />
            <span className="hidden sm:inline">Saved &amp; Applied</span>
            <span className="sm:hidden">Saved</span>
            {trackerCount > 0 && (
              <span className="sq-action-count type-label-sm data">{trackerCount}</span>
            )}
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={onOpenMonitors}
            data-testid="open-monitors-drawer"
            aria-label="Monitors and Account"
          >
            <Icon icon={Settings} size={12} />
            <span className="hidden md:inline">Monitors &amp; Account</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
