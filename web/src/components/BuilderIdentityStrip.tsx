import { useRef, useState, type ChangeEvent, type RefObject } from 'react';
import type { BuilderProfileDTO, ResumeSummaryDTO } from '../../../shared/types';
import { Code, DocumentPdf, Globe, Icon, Rocket, Upload } from '@/components/quartz/icon';
import { Alert, AlertDescription, AlertTitle } from '@/components/quartz/ui/alert';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import { Chip, ChipGroup } from '@/components/quartz/ui/chip';
import { InputControl } from '@/components/quartz/ui/input';
import { useUiGeneration } from '../hooks/useUiGeneration';
import { SOURCE_KIND_LABELS } from '../lib/api';

const MAX_RESUME_BYTES = 5 * 1024 * 1024;

export interface BuilderIdentityStripProps {
  profile: BuilderProfileDTO;
  resumeSummary?: ResumeSummaryDTO | null;
  uploadingResume?: boolean;
  resumeError?: string | null;
  fileInputRef?: RefObject<HTMLInputElement | null>;
  generationKey: string;
  selectedNodeId: string | null;
  onSelectSourceFilter: (sourceUrl: string, label: string) => void;
  onSelectStartupFilter: (startupName: string) => void;
  onUploadResume?: (payload: {
    fileName: string;
    contentBase64: string;
    extension: 'pdf' | 'docx';
  }) => Promise<void>;
  onClearResumeError?: () => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = raw.indexOf(',');
      resolve(commaIdx >= 0 ? raw.slice(commaIdx + 1) : raw);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export function BuilderIdentityStrip({
  profile,
  resumeSummary = null,
  uploadingResume = false,
  resumeError = null,
  fileInputRef,
  generationKey,
  selectedNodeId,
  onSelectSourceFilter,
  onSelectStartupFilter,
  onUploadResume,
  onClearResumeError,
}: BuilderIdentityStripProps) {
  const containerRef = useRef<HTMLElement>(null);
  const internalInputRef = useRef<HTMLInputElement>(null);
  const inputRef = fileInputRef ?? internalInputRef;
  const [localError, setLocalError] = useState<string | null>(null);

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
  const displayedError = localError || resumeError;

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset input value so selecting the same file again still triggers onChange
    event.target.value = '';
    if (!file || !onUploadResume) return;

    setLocalError(null);
    onClearResumeError?.();

    const lowerName = file.name.toLowerCase();
    const ext = lowerName.endsWith('.pdf')
      ? 'pdf'
      : lowerName.endsWith('.docx')
        ? 'docx'
        : null;

    if (!ext) {
      setLocalError('Unsupported file format. Please upload a .pdf or .docx resume.');
      return;
    }

    if (file.size === 0) {
      setLocalError('Selected resume file is empty. Please choose a valid .pdf or .docx file.');
      return;
    }

    if (file.size > MAX_RESUME_BYTES) {
      setLocalError('Resume file exceeds the 5 MiB limit. Compress or export a shorter PDF/DOCX.');
      return;
    }

    try {
      const contentBase64 = await readFileAsBase64(file);
      await onUploadResume({
        fileName: file.name,
        contentBase64,
        extension: ext,
      });
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Could not read or upload your resume file.'
      );
    }
  };

  return (
    <div className="relative">
      {onUploadResume && (
        <InputControl
          ref={inputRef}
          type="file"
          accept=".pdf,.docx"
          aria-label="Upload PDF or DOCX resume"
          className="sr-only"
          onChange={(e) => {
            void handleFileChange(e);
          }}
          data-testid="resume-file-input"
        />
      )}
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

        {/* Scraped source chips + 1-credit PDF/DOCX resume upload */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {profile.sources.length > 0 && (
            <ChipGroup>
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
                    <Icon icon={src.kind === 'resume' ? DocumentPdf : Globe} size={12} />
                    <span>{SOURCE_KIND_LABELS[src.kind]}</span>
                    <span className="text-text-3">{src.handle}</span>
                  </Chip>
                );
              })}
            </ChipGroup>
          )}

          {onUploadResume && (
            <Button
              variant="secondary"
              size="sm"
              pending={uploadingResume}
              pendingLabel="Parsing resume..."
              onClick={() => inputRef.current?.click()}
              data-testid="upload-resume-button"
            >
              <Icon icon={Upload} size={12} />
              <span>
                {resumeSummary ? 'Replace Resume (1 cr)' : 'Upload PDF/DOCX Resume (1 cr)'}
              </span>
            </Button>
          )}
        </div>
      </div>

      {displayedError && (
        <Alert
          status="fail"
          size="sm"
          data-testid="resume-upload-error"
          onDismiss={() => {
            setLocalError(null);
            onClearResumeError?.();
          }}
        >
          <AlertTitle>Resume upload failed</AlertTitle>
          <AlertDescription>{displayedError}</AlertDescription>
        </Alert>
      )}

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
    </div>
  );
}
