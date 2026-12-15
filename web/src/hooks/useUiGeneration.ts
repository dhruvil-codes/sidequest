import { useEffect, useRef, type RefObject } from 'react';
import {
  generate,
  scan as startScanOverlay,
  type GenerateOptions,
  type GenerationMode,
  type GenerationRun,
  type GenerationVariant,
} from '@/lib/transitions/ui-generation.js';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return true;
  if (document.querySelector('[data-force-reduced-motion]')) return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface UseUiGenerationOptions {
  /** Whether the element is ready to play its generation animation. */
  enabled: boolean;
  /** Change this key to replay once (e.g. scanId or brief id). */
  triggerKey: string | number;
  variant?: GenerationVariant;
  /**
   * When true, plays 'skeleton-texts' on wide desktop (>=1280px) and falls back to 'skeleton' below 1280px.
   * Otherwise uses `mode` directly.
   */
  responsiveTexts?: boolean;
  mode?: GenerationMode;
  duration?: number;
  delay?: number;
  steps?: string[];
  done?: string;
  title?: string;
  maxParts?: number;
}

/**
 * Plays Jakub's verbatim transitions-ui-generation animation once per triggerKey after fonts load.
 * Automatically respects prefers-reduced-motion and cleans up on unmount.
 */
export function useUiGeneration<T extends HTMLElement>(
  ref: RefObject<T | null>,
  options: UseUiGenerationOptions
): void {
  const playedKeyRef = useRef<string | number | null>(null);
  const {
    enabled,
    triggerKey,
    variant = 'ui',
    responsiveTexts = false,
    mode = 'skeleton',
    duration,
    delay = 0,
    steps,
    done,
    title,
    maxParts,
  } = options;

  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el || !triggerKey) return;
    if (playedKeyRef.current === triggerKey) return;
    playedKeyRef.current = triggerKey;

    if (prefersReducedMotion()) return;

    let cancelled = false;
    let activeRun: GenerationRun | null = null;

    const resolveMode = (): GenerationMode => {
      if (responsiveTexts) {
        return window.innerWidth >= 1280 ? 'skeleton-texts' : 'skeleton';
      }
      return mode;
    };

    const start = async () => {
      try {
        if (document.fonts?.ready) {
          await document.fonts.ready;
        }
      } catch {
        // Proceed even if FontFaceSet rejects
      }
      if (cancelled || !ref.current) return;

      const genOpts: GenerateOptions = {
        variant,
        mode: resolveMode(),
        delay,
      };
      if (duration !== undefined) genOpts.duration = duration;
      if (steps) genOpts.steps = steps;
      if (done) genOpts.done = done;
      if (title) genOpts.title = title;
      if (maxParts !== undefined) genOpts.maxParts = maxParts;

      activeRun = generate(ref.current, genOpts);
    };

    const raf = window.requestAnimationFrame(() => {
      void start();
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
      activeRun?.cancel();
    };
  }, [
    ref,
    enabled,
    triggerKey,
    variant,
    responsiveTexts,
    mode,
    duration,
    delay,
    steps,
    done,
    title,
    maxParts,
  ]);
}

/**
 * Runs Jakub's looping `scan` variant while an element is actively being inspected/scraped,
 * then cleanly cancels when `active` flips to false.
 */
export function useUiScanOverlay<T extends HTMLElement>(
  ref: RefObject<T | null>,
  active: boolean
): void {
  useEffect(() => {
    const el = ref.current;
    if (!active || !el || prefersReducedMotion()) return;
    const run = startScanOverlay(el, { variant: 'scan' });
    return () => {
      run.cancel();
    };
  }, [ref, active]);
}
