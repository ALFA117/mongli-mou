"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { useLang } from "@/components/i18n/Idioma";

type Tone = "success" | "info" | "error";
type ToastItem = { id: number; title: string; body?: string; tone: Tone };

const Ctx = createContext<(t: Omit<ToastItem, "id">) => void>(() => {});
export const useToast = () => useContext(Ctx);

const ICON = { success: CheckCircle2, info: Info, error: TriangleAlert };
const TONE = {
  success: "text-accent-fg",
  info: "text-info",
  error: "text-danger",
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const cerrar = useLang() === "es" ? "Cerrar aviso" : "Close notice";
  const push = useCallback((t: Omit<ToastItem, "id">) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s.slice(-2), { ...t, id }]);
    setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), 4200);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[90] flex flex-col items-center gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-end sm:pr-6"
      >
        <AnimatePresence initial={false}>
          {items.map((t) => {
            const Icon = ICON[t.tone];
            return (
              <motion.div
                key={t.id}
                layout
                role={t.tone === "error" ? "alert" : "status"}
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.15 } }}
                transition={{ type: "spring", stiffness: 320, damping: 26 }}
                className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-line-strong bg-surface/95 p-4 shadow-2 backdrop-blur"
              >
                <Icon className={`mt-0.5 size-5 shrink-0 ${TONE[t.tone]}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">{t.title}</p>
                  {t.body && <p className="text-sm text-muted">{t.body}</p>}
                </div>
                <button
                  type="button"
                  aria-label={cerrar}
                  onClick={() => setItems((s) => s.filter((x) => x.id !== t.id))}
                  className="-m-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-subtle hover:text-ink"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}
