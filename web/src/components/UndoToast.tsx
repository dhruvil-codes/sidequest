import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Check, RotateCcw, X } from 'lucide-react';

export interface ToastPayload {
  message: string;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
  durationMs?: number;
}

interface ToastContextValue {
  showToast: (payload: ToastPayload) => void;
  dismissToast: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(ToastPayload & { id: number }) | null>(null);
  const timerRef = useRef<number | null>(null);

  const dismissToast = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (payload: ToastPayload) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      const id = Date.now();
      setToast({ ...payload, id });
      const duration = payload.durationMs ?? (payload.onAction ? 6500 : 3200);
      timerRef.current = window.setTimeout(() => {
        setToast((current) => (current?.id === id ? null : current));
        timerRef.current = null;
      }, duration);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="toast"
          className="fixed inset-x-4 bottom-5 z-50 mx-auto flex max-w-[440px] items-center justify-between gap-3 rounded-[14px] border border-[#26292E] bg-[#141517] px-4 py-3 text-[13px] text-white shadow-[0_14px_36px_rgba(15,23,42,0.18)]"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {!toast.onAction && (
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#15803D]/25 text-[#4ADE80]">
                <Check className="h-3.5 w-3.5" />
              </span>
            )}
            <span className="truncate font-medium text-white">{toast.message}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                onClick={() => {
                  const fn = toast.onAction;
                  dismissToast();
                  if (fn) void fn();
                }}
                className="inline-flex items-center gap-1 rounded-[8px] bg-[#1D85FF] px-2.5 py-1 text-[12px] font-medium text-white transition-colors hover:bg-[#1472E6] cursor-pointer sq-focus"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{toast.actionLabel}</span>
              </button>
            )}
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Dismiss notification"
              className="rounded-md p-1 text-[#9499A3] transition-colors hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
