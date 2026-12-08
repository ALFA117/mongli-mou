"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

/** Vuelve a pedir la lista al servidor (Horizon con caché de 15 s). */
export function RefreshButton({ label = "Actualizar · Refresh" }: { label?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      onClick={() => start(() => router.refresh())}
      disabled={pending}
      aria-busy={pending || undefined}
      className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line-strong px-4 text-sm font-medium text-ink transition-colors hover:border-banana disabled:cursor-wait disabled:opacity-60"
    >
      <RefreshCw className={`size-4 ${pending ? "motion-safe:animate-spin" : ""}`} aria-hidden />
      {label}
    </button>
  );
}
