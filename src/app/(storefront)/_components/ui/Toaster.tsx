"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastVariant = "success" | "error" | "info";
type Toast = {
  id: number;
  message: string;
  variant: ToastVariant;
  action?: { href: string; label: string };
};

type Listener = (toasts: Toast[]) => void;

let currentToasts: Toast[] = [];
const listeners = new Set<Listener>();
let activeDialogToasters = 0;

function notify() {
  for (const l of listeners) l(currentToasts);
}

function pushToast(message: string, variant: ToastVariant = "success", action?: Toast["action"]) {
  const id = Date.now() + Math.random();
  currentToasts = [...currentToasts.slice(-2), { id, message, variant, action }];
  notify();
  if (typeof window !== "undefined") {
    window.setTimeout(() => {
      dismissToast(id);
    }, 4500);
  }
}

export function dismissToast(id: number) {
  const next = currentToasts.filter((x) => x.id !== id);
  if (next.length !== currentToasts.length) {
    currentToasts = next;
    notify();
  }
}

type ToastFn = ((message: string, action?: Toast["action"]) => void) & {
  success: (message: string, action?: Toast["action"]) => void;
  error: (message: string, action?: Toast["action"]) => void;
  info: (message: string, action?: Toast["action"]) => void;
};

export const toast: ToastFn = Object.assign(
  (message: string, action?: Toast["action"]) => pushToast(message, "success", action),
  {
    success: (message: string, action?: Toast["action"]) => pushToast(message, "success", action),
    error: (message: string, action?: Toast["action"]) => pushToast(message, "error", action),
    info: (message: string, action?: Toast["action"]) => pushToast(message, "info", action),
  },
);

const STYLES: Record<ToastVariant, string> = {
  success: "bg-forest-900 text-white",
  error: "bg-red-700 text-white",
  info: "bg-forest-800 text-white",
};

function ToastIcon({ variant }: { variant: ToastVariant }) {
  if (variant === "error") return <AlertCircle className="h-5 w-5 shrink-0 text-red-100" aria-hidden />;
  if (variant === "info") return <Info className="h-5 w-5 shrink-0 text-leaf-100" aria-hidden />;
  return <CheckCircle2 className="h-5 w-5 shrink-0 text-leaf-100" aria-hidden />;
}

export function Toaster({ inDialog = false }: { inDialog?: boolean }) {
  const [toasts, setToasts] = useState<Toast[]>(currentToasts);
  // A page-level toaster starts hidden if a dialog's toaster is already showing.
  const [hiddenBehindDialog, setHiddenBehindDialog] = useState(() => !inDialog && activeDialogToasters > 0);

  useEffect(() => {
    const listener: Listener = (list) => {
      setToasts(list);
      if (!inDialog) setHiddenBehindDialog(activeDialogToasters > 0);
    };
    listeners.add(listener);
    if (inDialog) {
      activeDialogToasters += 1;
      notify();
    }
    return () => {
      listeners.delete(listener);
      if (inDialog) {
        activeDialogToasters = Math.max(0, activeDialogToasters - 1);
        notify();
      }
    };
  }, [inDialog]);

  if (!inDialog && hiddenBehindDialog) return null;
  if (!toasts.length) return null;

  return (
    <div
      aria-live="polite"
      role="status"
      className="pointer-events-none fixed bottom-4 left-1/2 z-[100] flex w-[min(92vw,390px)] -translate-x-1/2 flex-col gap-2 sm:left-6 sm:translate-x-0"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-center gap-3 rounded-xl px-4 py-3 text-sm shadow-card-hover ${STYLES[t.variant]}`}
        >
          <ToastIcon variant={t.variant} />
          <span className="flex-1">{t.message}</span>
          {t.action && (
            <Link href={t.action.href} className="font-semibold underline underline-offset-2">
              {t.action.label}
            </Link>
          )}
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => dismissToast(t.id)}
            className="rounded p-1 hover:bg-white/10"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}
