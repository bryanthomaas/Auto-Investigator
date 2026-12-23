import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { KeyRound, AlertCircle, CheckCircle2, X } from 'lucide-react';

const ToastContext = createContext({
  showToast: () => {},
});

const DEFAULT_DURATION_MS = 5000;

function ToastItem({ toast, onDismiss }) {
  const [state, setState] = useState('entering');
  const timersRef = useRef([]);

  const startClose = useCallback(() => {
    setState('closing');
    const t = setTimeout(() => onDismiss(toast.id), 340);
    timersRef.current.push(t);
  }, [onDismiss, toast.id]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setState('open'));
    const autoClose = setTimeout(startClose, toast.duration || DEFAULT_DURATION_MS);
    timersRef.current.push(autoClose);
    return () => {
      cancelAnimationFrame(raf);
      timersRef.current.forEach(clearTimeout);
    };
  }, [startClose, toast.duration]);

  const Icon =
    toast.tone === 'positive'
      ? CheckCircle2
      : toast.tone === 'error'
      ? AlertCircle
      : KeyRound;

  const iconColor =
    toast.tone === 'positive'
      ? 'text-[var(--positive)]'
      : toast.tone === 'error'
      ? 'text-[var(--negative)]'
      : 'text-[var(--accent)]';

  return (
    <div
      data-state={state}
      role="status"
      aria-live="polite"
      className="toast-item pointer-events-auto w-[370px] max-w-[92vw] rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-float px-4 py-3.5 flex items-start gap-3"
    >
      <div className={`mt-0.5 flex-shrink-0 ${iconColor}`}>
        <Icon className="w-[18px] h-[18px]" strokeWidth={2} />
      </div>

      <div className="flex-1 min-w-0 space-y-1.5">
        {toast.title && (
          <div className="text-[14px] font-semibold text-[var(--text-primary)] leading-snug">
            {toast.title}
          </div>
        )}
        <p className="text-[13.5px] text-[var(--text-secondary)] leading-[1.45]">{toast.message}</p>
        {toast.actionLabel && toast.onAction && (
          <button
            type="button"
            onClick={() => {
              toast.onAction();
              startClose();
            }}
            className="text-[13px] font-semibold text-[var(--accent-ink)] hover:underline pt-0.5"
          >
            {toast.actionLabel} →
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={startClose}
        className="p-1 rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] flex-shrink-0"
        aria-label="Dismiss notification"
      >
        <X className="w-4 h-4" strokeWidth={1.75} />
      </button>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    ({ title, message, tone = 'accent', duration = DEFAULT_DURATION_MS, actionLabel, onAction }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, title, message, tone, duration, actionLabel, onAction }]);
    },
    []
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed bottom-5 right-5 z-[150] flex flex-col items-end gap-2.5 pointer-events-none">
            {toasts.map((t) => (
              <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
            ))}
          </div>,
          document.body
        )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
