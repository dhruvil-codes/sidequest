export type GenerationVariant =
  | 'ui'
  | 'generation'
  | 'text'
  | 'small-text'
  | 'image'
  | 'auto'
  | 'transform'
  | 'scan'
  | 'analyze';

export type GenerationMode = 'skeleton' | 'skeleton-texts';

export interface GenerateOptions {
  variant?: GenerationVariant;
  mode?: GenerationMode;
  duration?: number;
  delay?: number;
  steps?: string[];
  done?: string;
  code?: string[];
  title?: string;
  maxParts?: number;
  keys?: number;
  display?: number;
  maxGlyphs?: number;
  fade?: number;
  fadeDelay?: number;
  fadeStagger?: number | null;
  fadeBy?: 'character' | 'word' | 'gradient';
  dotScale?: number;
  to?: HTMLElement;
  onDone?: (element: HTMLElement) => void;
}

export interface GenerationRun {
  finished: Promise<void>;
  cancel: () => void;
  element: HTMLElement;
}

export function generate(element: HTMLElement, options?: GenerateOptions): GenerationRun;
export function scan(element: HTMLElement, options?: GenerateOptions): GenerationRun;
export function analyze(element: HTMLElement, options?: GenerateOptions): GenerationRun;
export function transform(oldEl: HTMLElement, newEl: HTMLElement, options?: GenerateOptions): GenerationRun;
export function auto(root?: ParentNode): void;
