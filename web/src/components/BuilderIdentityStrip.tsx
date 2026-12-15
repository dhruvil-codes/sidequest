import { useRef } from 'react';
import type { BuilderProfileDTO } from '../../../shared/types';
import { Code, Globe, Icon, Rocket } from '@/components/quartz/icon';
import { Badge } from '@/components/quartz/ui/badge';
import { Chip, ChipGroup } from '@/components/quartz/ui/chip';
import { useUiGeneration } from '../hooks/useUiGeneration';
import { SOURCE_KIND_LABELS } from '../lib/api';

export interface BuilderIdentityStripProps {
  profile: BuilderProfileDTO;
  generationKey: string;
  selectedNodeId: string | null;
  onSelectSourceFilter: (sourceUrl: string, label: string) => void;
  onSelectStartupFilter: (startupName: string) => void;
}

export function BuilderIdentityStrip({
  profile,
  generationKey,
  selectedNodeId,
  onSelectSourceFilter,
  onSelectStartupFilter,
}: BuilderIdentityStripProps) {
  const containerRef = useRef<HTMLElement>(null);

  useUiGeneration(containerRef, {
    enabled: Boolean(profile.handle),
    triggerKey: generationKey,
    variant: 'generation',
    mode: 'skeleton',
    duration: 1800,
    delay: 80,
    maxParts: 40,
  });

  const handleLabel = profile.handle.startsWith('@') ? profile.handle : `@${profile.handle}`;

  return (
    <section
      ref={containerRef}
      className="frame rounded-frame bg-page p-4 sm:p-5 space-y-4"
      data-testid="builder-identity-strip"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="type-heading-xs text-text-1">{handleLabel}</h2>
            <span className="type-body-sm text-text-3 data">
              {profile.sources.length} source{profile.sources.length === 1 ? '' : 's'} scanned
            </span>
          </div>
          {profile.bio && (
            <p className="type-body text-text-2 max-w-3xl">{profile.bio}</p>
          )}
        </div>

        {/* Scraped source chips */}
        {profile.sources.length > 0 && (
          <ChipGroup className="shrink-0">
            {profile.sources.map((src) => {
              const isSelected = Boolean(selectedNodeId && selectedNodeId.includes(src.kind));
              return (
                <Chip
                  key={src.url}
                  size="sm"
                  pressed={isSelected}
                  onPressedChange={() => onSelectSourceFilter(src.url, SOURCE_KIND_LABELS[src.kind])}
                  data-testid={`identity-source-${src.kind}`}
                >
                  <Icon icon={Globe} size={12} />
                  <span>{SOURCE_KIND_LABELS[src.kind]}</span>
                  <span className="text-text-3">{src.handle}</span>
                </Chip>
              );
            })}
          </ChipGroup>
        )}
      </div>

      {/* Startups, Flagship Projects & Stack */}
      <div className="grid grid-cols-1 gap-4 border-t border-hair pt-4 md:grid-cols-2">
        {/* Extracted Startups */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 type-label-sm text-text-3">
            <Icon icon={Rocket} size={12} />
            <span>Startups &amp; active ventures</span>
          </div>
          {profile.startups.length > 0 ? (
            <ChipGroup>
              {profile.startups.map((startup) => (
                <Chip
                  key={startup.id}
                  size="sm"
                  pressed={Boolean(
                    selectedNodeId &&
                      selectedNodeId.toLowerCase().includes(startup.name.toLowerCase().replace(/[^a-z0-9]+/g, '_'))
                  )}
                  onPressedChange={() => onSelectStartupFilter(startup.name)}
                  title={`${startup.name} (${startup.role}): ${startup.oneLiner}`}
                  data-testid={`identity-startup-${startup.id}`}
                >
                  <span>{startup.name}</span>
                  <span className="text-text-3">{startup.role}</span>
                </Chip>
              ))}
            </ChipGroup>
          ) : (
            <p className="type-body-sm text-text-3">
              Paste your X, LinkedIn, or startup URL in chat to map active ventures.
            </p>
          )}
        </div>

        {/* Flagship Projects & Core Stack */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 type-label-sm text-text-3">
            <Icon icon={Code} size={12} />
            <span>Projects &amp; technical stack</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {profile.projects.slice(0, 4).map((project) => (
              <Badge key={project} variant="outline" size="default">
                {project}
              </Badge>
            ))}
            {profile.skills.slice(0, 6).map((skill) => (
              <Badge key={skill} variant="secondary" size="default">
                {skill}
              </Badge>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
