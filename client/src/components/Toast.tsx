import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

type ToastType = 'success' | 'info' | 'error';

interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
}

interface ToastApi {
  success: (message: string) => void;
  info: (message: string) => void;
  error: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (type: ToastType, message: string) => {
      const id = nextIdRef.current++;
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      setTimeout(() => dismiss(id), 3500);
    },
    [dismiss]
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (msg) => push('success', msg),
      info: (msg) => push('info', msg),
      error: (msg) => push('error', msg),
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-[calc(100vw-2.5rem)] max-w-sm flex-col gap-2"
      >
        {toasts.map((t) => {
          const styles =
            t.type === 'success'
              ? 'border-emerald-200 dark:border-emerald-800 bg-white dark:bg-br-navy-card text-slate-900 dark:text-slate-100'
              : t.type === 'error'
                ? 'border-rose-200 dark:border-rose-800 bg-white dark:bg-br-navy-card text-slate-900 dark:text-slate-100'
                : 'border-blue-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card text-slate-900 dark:text-slate-100';

          return (
            <div
              key={t.id}
              className={`pointer-events-auto animate-toast-enter flex items-start gap-2.5 rounded-xl border px-3.5 py-3 shadow-lg ${styles}`}
            >
              {t.type === 'success' && (
                <CheckCircle2 className="animate-check-pop mt-0.5 h-4 w-4 shrink-0 text-br-green dark:text-emerald-400" />
              )}
              {t.type === 'info' && (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-br-blue dark:text-br-yellow" />
              )}
              {t.type === 'error' && (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              )}
              <span className="flex-1 text-xs font-medium leading-relaxed">{t.message}</span>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Fechar notificação"
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast deve ser usado dentro de ToastProvider.');
  }
  return ctx;
}
