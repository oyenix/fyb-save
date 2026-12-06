// File: frontend/components/ui.tsx
"use client";

import { Loader2, PiggyBank, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { gradientFor, initials } from "@/lib/format";
import { useReducedMotion } from "@/lib/hooks";

/* ── Logo: gold sunburst emblem + Deco wordmark ───────────────────────── */
export function Logo({ href = "/" }: { light?: boolean; href?: string }) {
  return (
    <Link href={href} className="group flex shrink-0 items-center gap-2.5" aria-label="FYBSave home">
      <Sunburst className="h-10 w-10 transition-transform duration-700 group-hover:rotate-45" />
      <span className="leading-none">
        <span className="foil block font-display text-[22px] font-bold tracking-[0.12em]">FYB</span>
        <span className="block font-display text-[10px] font-semibold tracking-[0.55em] text-gold">SAVE</span>
      </span>
    </Link>
  );
}

/** Art Deco sunburst medallion (the FYBSave mark). */
export function Sunburst({ className = "h-10 w-10" }: { className?: string }) {
  const rays = Array.from({ length: 24 }, (_, i) => i * 15);
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="fs-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFF1C1" />
          <stop offset=".45" stopColor="#D9B14C" />
          <stop offset="1" stopColor="#9A6F24" />
        </linearGradient>
      </defs>
      {rays.map((a) => (
        <line key={a} x1="20" y1="20" x2="20" y2={a % 30 === 0 ? 1 : 4} stroke="url(#fs-gold)" strokeWidth={a % 30 === 0 ? 1.4 : 0.8} transform={`rotate(${a} 20 20)`} />
      ))}
      <circle cx="20" cy="20" r="9.5" fill="#0F2220" stroke="url(#fs-gold)" strokeWidth="1.4" />
      <path d="M20 13.5 L25.5 20 L20 26.5 L14.5 20 Z" fill="url(#fs-gold)" />
    </svg>
  );
}

/* ── Spinner ──────────────────────────────────────────────────────────── */
export function Spinner({ className = "h-5 w-5" }: { className?: string }) {
  return <Loader2 className={`animate-spin ${className}`} />;
}

/* ── Candidate avatar ─────────────────────────────────────────────────── */
export function Avatar({
  name,
  src,
  seed,
  className = "h-10 w-10 rounded-full text-sm",
}: {
  name: string;
  src?: string | null;
  seed: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={name} onError={() => setFailed(true)} className={`object-cover ${className}`} />;
  }
  return (
    <div
      className={`flex items-center justify-center bg-gradient-to-br font-display font-bold text-ink ${gradientFor(seed)} ${className}`}
      aria-label={name}
    >
      {initials(name)}
    </div>
  );
}

/* ── Progress bar (animates on load, with a moving sheen) ─────────────── */
const BAR: Record<string, string> = {
  "bg-brand": "bg-gradient-to-r from-[#9A6F24] via-[#E2BD5A] to-[#FFF1C1]",
  "bg-jade": "bg-gradient-to-r from-[#1E7D61] via-[#3FB58F] to-[#9BE3C9]",
};

export function ProgressBar({ value, color = "bg-brand", className = "h-3" }: { value: number; color?: string; className?: string }) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const t = requestAnimationFrame(() => setW(Math.max(0, Math.min(100, value))));
    return () => cancelAnimationFrame(t);
  }, [value]);
  return (
    <div className={`w-full overflow-hidden rounded-full bg-white/[0.07] ring-1 ring-gold/15 ${className}`}>
      <div className={`sheen h-full rounded-full ${BAR[color] || color} transition-[width] duration-[900ms] ease-out`} style={{ width: `${w}%` }} />
    </div>
  );
}

/* ── Count-up number ──────────────────────────────────────────────────── */
export function CountUp({ value, format = (n: number) => n.toLocaleString("en-NG") }: { value: number; format?: (n: number) => string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(0);
  const first = useRef(true);

  useEffect(() => {
    if (reduced || !first.current) {
      setShown(value);
      return;
    }
    first.current = false;
    const start = performance.now();
    const dur = 900;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);

  return <>{format(shown)}</>;
}

/* ── Modal / bottom sheet ─────────────────────────────────────────────── */
export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidth = "sm:max-w-[480px]",
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Keep the latest onClose without re-running the open/close effect.
  // (Parents often pass a new function every render; re-running the effect
  // would steal focus from whatever field the user is typing in.)
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const prevFocus = document.activeElement as HTMLElement | null;
    setTimeout(() => panelRef.current?.querySelector<HTMLElement>("input,button,textarea,select")?.focus(), 30);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
      if (e.key === "Tab" && panelRef.current) {
        const els = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),textarea,select,[tabindex]:not([tabindex="-1"])'
        );
        if (!els.length) return;
        const firstEl = els[0];
        const lastEl = els[els.length - 1];
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-[3px] animate-fadeIn" onClick={onClose} />
      <div
        ref={panelRef}
        className={`relative max-h-[92vh] w-full overflow-y-auto rounded-t-[28px] border-2 border-b-0 border-line bg-paper p-6 animate-sheetUp sm:animate-pop sm:rounded-[28px] sm:border-b-2 sm:shadow-lift ${maxWidth}`}
      >
        <button
          aria-label="Close"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full border border-gold/30 bg-card p-1.5 text-gold"
        >
          <X className="h-4 w-4" strokeWidth={3} />
        </button>
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-line sm:hidden" />
        {children}
      </div>
    </div>,
    document.body
  );
}

/* ── Confirm dialog ───────────────────────────────────────────────────── */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  danger = false,
  loading = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="sm:max-w-[420px]">
      <h3 className="h3 pr-8">{title}</h3>
      <p className="mt-2 text-muted">{body}</p>
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} onClick={onConfirm} disabled={loading}>
          {loading && <Spinner className="h-4 w-4" />}
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/* ── Empty / error states ─────────────────────────────────────────────── */
export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  text?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <div className="emblem mb-6 h-16 w-16">{icon}</div>
      <h3 className="h3">{title}</h3>
      {text && <p className="mt-2 max-w-md text-muted">{text}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

/* ── Skeletons ────────────────────────────────────────────────────────── */
export function CardSkeleton() {
  return (
    <div className="card overflow-hidden">
      <div className="skeleton h-32 rounded-none border-b border-line" />
      <div className="space-y-3 p-5">
        <div className="skeleton h-5 w-16" />
        <div className="skeleton h-6 w-3/4" />
        <div className="skeleton h-4 w-full" />
        <div className="skeleton h-4 w-1/2" />
      </div>
    </div>
  );
}

export function RowSkeleton() {
  return (
    <div className="flex items-center gap-4 py-4">
      <div className="skeleton h-10 w-10 rounded-full" />
      <div className="flex-1 space-y-2">
        <div className="skeleton h-4 w-1/3" />
        <div className="skeleton h-3 w-1/4" />
      </div>
      <div className="skeleton h-8 w-20" />
    </div>
  );
}

/* ── Field wrapper ────────────────────────────────────────────────────── */
export function Field({
  label,
  error,
  helper,
  htmlFor,
  children,
}: {
  label: string;
  error?: string;
  helper?: React.ReactNode;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="label">
        {label}
      </label>
      {children}
      {error ? <p className="field-error">{error}</p> : helper ? <div className="helper">{helper}</div> : null}
    </div>
  );
}
