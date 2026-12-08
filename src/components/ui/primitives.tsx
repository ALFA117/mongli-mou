"use client";

import Link from "next/link";
import { forwardRef, useId } from "react";
import { motion, type HTMLMotionProps } from "motion/react";
import { Loader2, RotateCcw, Inbox, TriangleAlert } from "lucide-react";
import { useLang } from "@/components/i18n/Idioma";

const SPRING = { type: "spring", stiffness: 400, damping: 22 } as const;

type Variant = "primary" | "secondary" | "ghost";
const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-accent text-accent-ink shadow-glow hover:bg-accent-strong",
  secondary:
    "border border-line-strong bg-surface/70 text-ink backdrop-blur hover:border-accent hover:text-accent-fg",
  ghost: "text-muted hover:text-ink hover:bg-surface-2",
};
const BASE =
  "relative inline-flex min-h-11 cursor-pointer select-none items-center justify-center gap-2 rounded-full px-5 py-2.5 text-[15px] font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-60";

type ButtonProps = Omit<HTMLMotionProps<"button">, "children"> & {
  variant?: Variant;
  loading?: boolean;
  children?: React.ReactNode;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", loading, className = "", children, disabled, ...rest },
  ref,
) {
  return (
    <motion.button
      ref={ref}
      whileHover={disabled || loading ? undefined : { scale: 1.03 }}
      whileTap={disabled || loading ? undefined : { scale: 0.97 }}
      transition={SPRING}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${BASE} ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </motion.button>
  );
});

const MotionLink = motion.create(Link);

export function ButtonLink({
  href,
  variant = "primary",
  className = "",
  children,
  ...rest
}: { href: string; variant?: Variant; className?: string; children: React.ReactNode } & Omit<
  React.ComponentProps<typeof Link>,
  "href" | "className" | "children"
>) {
  return (
    <MotionLink
      href={href}
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.97 }}
      transition={SPRING}
      className={`${BASE} ${VARIANTS[variant]} ${className}`}
      {...(rest as object)}
    >
      {children}
    </MotionLink>
  );
}

export function Card({
  className = "",
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`rounded-2xl border border-line bg-surface/75 shadow-1 backdrop-blur-md ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

export function Badge({
  tone = "accent",
  children,
  className = "",
}: {
  tone?: "accent" | "gold" | "info" | "danger" | "neutral";
  children: React.ReactNode;
  className?: string;
}) {
  const t = {
    accent: "bg-accent-soft text-accent-fg",
    gold: "bg-gold-soft text-gold",
    info: "bg-info-soft text-info",
    danger: "bg-danger-soft text-danger",
    neutral: "bg-surface-2 text-muted",
  }[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-xs font-semibold ${t} ${className}`}>
      {children}
    </span>
  );
}

export function Input({
  label,
  error,
  hint,
  className = "",
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={!!error || undefined}
        aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
        className={`min-h-11 w-full rounded-xl border bg-surface-2 px-4 py-2.5 text-base text-ink outline-none transition-colors placeholder:text-subtle focus:border-accent ${
          error ? "border-danger" : "border-line-strong"
        }`}
        {...rest}
      />
      {error ? (
        <p id={`${id}-err`} role="alert" className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-subtle">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-lg bg-surface-3 ${className}`} />;
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-surface-2 text-subtle">
        <Inbox className="size-6" aria-hidden />
      </span>
      <p className="font-semibold text-ink">{title}</p>
      <p className="max-w-sm text-sm text-muted">{body}</p>
      {action}
    </div>
  );
}

export function ErrorState({ cause, fix, onRetry }: { cause: string; fix: string; onRetry: () => void }) {
  const reintentar = useLang() === "es" ? "Reintentar" : "Try again";
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-danger-soft text-danger">
        <TriangleAlert className="size-6" aria-hidden />
      </span>
      <p className="font-semibold text-ink">{cause}</p>
      <p className="max-w-sm text-sm text-muted">{fix}</p>
      <Button variant="secondary" onClick={onRetry}>
        <RotateCcw className="size-4" aria-hidden /> {reintentar}
      </Button>
    </div>
  );
}

/** Dirección o hash truncado en medio, en mono. */
export function Mono({ value, keep = 6, className = "" }: { value: string; keep?: number; className?: string }) {
  const short = value.length > keep * 2 + 3 ? `${value.slice(0, keep)}…${value.slice(-keep)}` : value;
  return (
    <span title={value} className={`font-mono ${className}`}>
      {short}
    </span>
  );
}
