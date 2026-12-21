import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const TONE_STYLES = Object.freeze({
  success: {
    box: 'border-emerald-200 bg-emerald-50 text-emerald-950',
    icon: CheckCircle2,
    iconColor: 'text-emerald-600',
  },
  error: {
    box: 'border-rose-200 bg-rose-50 text-rose-950',
    icon: AlertCircle,
    iconColor: 'text-rose-600',
  },
  info: {
    box: 'border-slate-200 bg-white text-slate-900',
    icon: Info,
    iconColor: 'text-blue-600',
  },
});

export function ToastRegion({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const style = TONE_STYLES[toast.tone] || TONE_STYLES.info;
        const Icon = style.icon;

        return (
          <div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start gap-3 rounded-lg border px-3.5 py-3 shadow-lg ${style.box}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`} />
            <div className="min-w-0 flex-1 text-xs leading-relaxed">
              {toast.title ? (
                <p className="font-semibold">{toast.title}</p>
              ) : null}
              <p className={toast.title ? 'mt-0.5 opacity-90' : 'font-medium'}>
                {toast.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="rounded p-0.5 opacity-60 transition-opacity hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
