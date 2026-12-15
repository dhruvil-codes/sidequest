import { useState } from 'react';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type OpportunityCardDTO,
} from '../../../shared/types';
import { Bookmark, CheckCircle, Icon, Launch, MagicWand } from '@/components/quartz/icon';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/quartz/ui/dialog';
import { Empty, EmptyDescription, EmptyTitle } from '@/components/quartz/ui/empty-state';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@/components/quartz/ui/segmented-control';
import { NativeSelect, NativeSelectOption } from '@/components/quartz/ui/select';
import { CATEGORY_KIND } from '../lib/categoryKind';
import {
  APPLICATION_STATUS_LABELS,
  CATEGORY_LABELS,
  formatDeadlineSummary,
  isSafeExternalHttpsUrl,
} from '../lib/format';
import { OrgLogoBadge } from './OrgLogoBadge';

export interface SavedAppliedDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opportunities: OpportunityCardDTO[];
  onToggleSave: (opp: OpportunityCardDTO) => Promise<void>;
  onToggleApplied: (opp: OpportunityCardDTO) => Promise<void>;
  onUpdateStatus: (opp: OpportunityCardDTO, status: ApplicationStatus) => Promise<void>;
  onPrepInChat: (opp: OpportunityCardDTO) => void;
}

export function SavedAppliedDrawer({
  open,
  onOpenChange,
  opportunities,
  onToggleSave,
  onToggleApplied,
  onUpdateStatus,
  onPrepInChat,
}: SavedAppliedDrawerProps) {
  const [tab, setTab] = useState<'saved' | 'applied'>('saved');

  const savedItems = opportunities.filter((o) => o.saved && !o.hidden);
  const appliedItems = opportunities.filter((o) => o.applied);
  const visibleItems = tab === 'saved' ? savedItems : appliedItems;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sq-drawer-panel"
        data-testid="saved-applied-drawer"
      >
        <DialogHeader>
          <DialogTitle>Saved &amp; Applied</DialogTitle>
          <DialogDescription>
            Track shortlisted opportunities, update application stages, or open Deep Prep in chat.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          <SegmentedControl
            value={tab}
            onValueChange={(next) => {
              if (next === 'saved' || next === 'applied') setTab(next);
            }}
            size="sm"
          >
            <SegmentedControlItem value="saved" count={savedItems.length}>
              Saved
            </SegmentedControlItem>
            <SegmentedControlItem value="applied" count={appliedItems.length}>
              Applied
            </SegmentedControlItem>
          </SegmentedControl>

          {visibleItems.length === 0 ? (
            <Empty reason="empty" variant="plain">
              <EmptyTitle>
                {tab === 'saved' ? 'No saved opportunities yet' : 'No applications tracked yet'}
              </EmptyTitle>
              <EmptyDescription>
                {tab === 'saved'
                  ? 'Bookmark any matched opportunity from the graph or grid to keep it here.'
                  : 'Mark an opportunity as applied to track drafting, submission, and interview stages.'}
              </EmptyDescription>
            </Empty>
          ) : (
            <div className="divide-y divide-hair border-y border-hair">
              {visibleItems.map((opp) => {
                const deadline = formatDeadlineSummary(opp);
                const safeHref = isSafeExternalHttpsUrl(opp.officialUrl) ? opp.officialUrl : null;
                return (
                  <article
                    key={opp.id}
                    className="py-4 space-y-3"
                    data-testid={`drawer-opp-${opp.id}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <OrgLogoBadge
                          brand={opp.brand}
                          organization={opp.organization}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="type-label-sm text-text-2 truncate">
                              {opp.organization}
                            </span>
                            <Badge kind={CATEGORY_KIND[opp.category]} size="sm">
                              {CATEGORY_LABELS[opp.category]}
                            </Badge>
                          </div>
                          <h3 className="type-label text-text-1 mt-0.5">{opp.title}</h3>
                          <div className="flex flex-wrap items-center gap-2 mt-1 type-body-sm text-text-2">
                            <span className="data text-text-1">{opp.valueDisplay}</span>
                            <span className="text-text-3" aria-hidden="true">
                              /
                            </span>
                            <span
                              data-status={deadline.tone === 'amber' ? 'warn' : undefined}
                              className={
                                deadline.tone === 'amber' ? 'text-warn-text data' : 'text-text-2 data'
                              }
                            >
                              {deadline.text}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {tab === 'applied' && (
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor={`drawer-status-${opp.id}`}
                          className="type-label-sm text-text-2 shrink-0"
                        >
                          Stage
                        </label>
                        <NativeSelect
                          id={`drawer-status-${opp.id}`}
                          size="sm"
                          value={opp.applicationStatus}
                          onChange={(event) => {
                            void onUpdateStatus(opp, event.target.value as ApplicationStatus);
                          }}
                          data-testid={`drawer-status-select-${opp.id}`}
                        >
                          {APPLICATION_STATUSES.map((status) => (
                            <NativeSelectOption key={status} value={status}>
                              {APPLICATION_STATUS_LABELS[status]}
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      {safeHref && (
                        <Button
                          variant="secondary"
                          size="sm"
                          nativeButton={false}
                          role="link"
                          render={
                            <a href={safeHref} target="_blank" rel="noopener noreferrer" />
                          }
                        >
                          <Icon icon={Launch} size={12} />
                          <span>Apply on {opp.organization}</span>
                        </Button>
                      )}

                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          onOpenChange(false);
                          onPrepInChat(opp);
                        }}
                      >
                        <Icon icon={MagicWand} size={12} />
                        <span>Prep in chat</span>
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        pressed={opp.saved}
                        onPressedChange={() => {
                          void onToggleSave(opp);
                        }}
                      >
                        <Icon icon={Bookmark} size={12} />
                        <span>{opp.saved ? 'Saved' : 'Save'}</span>
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        pressed={opp.applied}
                        onPressedChange={() => {
                          void onToggleApplied(opp);
                        }}
                      >
                        <Icon icon={CheckCircle} size={12} />
                        <span>{opp.applied ? 'Applied' : 'Mark applied'}</span>
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
