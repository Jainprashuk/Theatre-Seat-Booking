import type { ReactNode } from "react";

import { ApiError } from "../api/client";

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 py-16 text-stone-400">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-stone-600 border-t-brand-400" />
      <span className="text-sm">{label}…</span>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-red-900/60 bg-red-950/30 p-6 text-center">
      <p className="text-red-200">{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-4 rounded-full bg-stone-800 px-4 py-2 text-sm font-medium hover:bg-stone-700"
        >
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-dashed border-stone-800 p-10 text-center">
      <p className="font-medium text-stone-200">{title}</p>
      {children && <div className="mt-2 text-sm text-stone-400">{children}</div>}
    </div>
  );
}
