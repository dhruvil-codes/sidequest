import { useMemo, useState, type FormEvent } from 'react';
import { Icon, Link as LinkIcon, Send } from '@/components/quartz/icon';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import { ChipButton, ChipGroup } from '@/components/quartz/ui/chip';
import { Input } from '@/components/quartz/ui/input';
import { detectSourceKindFromUrl, SOURCE_KIND_LABELS } from '../lib/api';

export interface WorkspacePromptBarProps {
  suggestedPrompts: string[];
  disabled: boolean;
  sending: boolean;
  onSend: (message: string) => Promise<void>;
}

const DETECT_URL_RE =
  /(?:https?:\/\/[^\s]+|\b(?:www\.)?(?:github\.com|x\.com|twitter\.com|linkedin\.com)\/[^\s]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:dev|io|ai|app|co|me|so|xyz|org|com|net)\/[^\s]*)/i;

export function WorkspacePromptBar({
  suggestedPrompts,
  disabled,
  sending,
  onSend,
}: WorkspacePromptBarProps) {
  const [value, setValue] = useState('');

  const detectedSourceLabel = useMemo(() => {
    const match = DETECT_URL_RE.exec(value);
    if (!match) return null;
    const kind = detectSourceKindFromUrl(match[0]);
    return SOURCE_KIND_LABELS[kind];
  }, [value]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = value.trim();
    if (!trimmed || disabled || sending) return;
    setValue('');
    await onSend(trimmed);
  };

  return (
    <div
      className="sticky bottom-0 z-10 border-t border-hair bg-page"
      data-testid="workspace-prompt-bar"
    >
      <div className="mx-auto max-w-6xl px-4 py-3 sm:px-8 space-y-2.5">
        {/* Clickable suggested prompts */}
        {suggestedPrompts.length > 0 && (
          <ChipGroup className="overflow-x-auto flex-nowrap pb-0.5">
            {suggestedPrompts.slice(0, 4).map((prompt) => (
              <ChipButton
                key={prompt}
                size="xs"
                disabled={disabled || sending}
                onClick={() => {
                  void onSend(prompt);
                }}
                data-testid="suggested-prompt-chip"
              >
                {prompt}
              </ChipButton>
            ))}
          </ChipGroup>
        )}

        {/* Composer form */}
        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="space-y-2"
        >
          {detectedSourceLabel && (
            <div
              className="flex items-center gap-2"
              data-motion="reveal"
              data-testid="prompt-url-detected"
            >
              <Badge variant="outline" size="sm">
                <Icon icon={LinkIcon} size={12} />
                <span>{detectedSourceLabel} link detected, will scrape via Context.dev</span>
              </Badge>
            </div>
          )}

          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <label htmlFor="workspace-prompt-input" className="sr-only">
                Ask Sidequest or paste another link
              </label>
              <Input
                id="workspace-prompt-input"
                data-testid="workspace-prompt-input"
                value={value}
                onValueChange={setValue}
                disabled={disabled || sending}
                placeholder="Ask to filter grants, prep an application, or paste your X, LinkedIn, or startup link"
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              size="default"
              pending={sending}
              pendingLabel="Sending..."
              disabled={disabled || !value.trim()}
              data-testid="workspace-prompt-submit"
            >
              <Icon icon={Send} size={12} />
              <span>Send</span>
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
