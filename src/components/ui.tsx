"use client";
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { Member } from "@/lib/types";

/** Lighter tint of a runner color for text on the near-black background. */
export function textTint(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * 0.35);
  const r = mix((n >> 16) & 255), g = mix((n >> 8) & 255), b = mix(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

/** Line pattern per runner so color is never the only cue. */
export function dashFor(m: Pick<Member, "rotation_slot"> | null): string | undefined {
  if (!m) return undefined; // team: solid
  return [undefined, "6 3", "1.5 3", "8 3 2 3"][m.rotation_slot] ?? undefined;
}

export function Avatar({ m, size = 32 }: { m: Member; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (!failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/avatars/${m.slug}.webp`}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        onError={() => setFailed(true)}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size, boxShadow: `0 0 0 2px ${m.color}`, background: `${m.color}29` }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold"
      style={{ width: size, height: size, fontSize: size * 0.38, color: textTint(m.color), background: `${m.color}29`, boxShadow: `0 0 0 2px ${m.color}` }}
    >
      {m.initials}
    </span>
  );
}

export function Bar({ pct, color = "var(--color-fg)", height = 3, label }: { pct: number; color?: string; height?: number; label?: string }) {
  const w = Math.max(0, Math.min(100, pct));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(w)}
      className="w-full overflow-hidden bg-line"
      style={{ height, borderRadius: height }}
    >
      <div className="bar-fill h-full" style={{ width: `${w}%`, background: color, borderRadius: height }} />
    </div>
  );
}

export function Segmented<T extends string>({
  value, options, onChange, label,
}: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-5">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 border-b text-[13px] ${value === o.value ? "border-fg font-semibold text-fg" : "border-transparent text-muted"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <button aria-label="Dismiss" tabIndex={-1} className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="animate-rise relative max-h-[92dvh] w-full max-w-[520px] overflow-y-auto rounded-t-[22px] border-t border-line-2 bg-panel px-5 pt-3 outline-none"
        style={{ paddingBottom: "calc(20px + var(--safe-bottom))" }}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded bg-line-2" aria-hidden="true" />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="num text-[24px] font-semibold tracking-wide">{title}</h2>
          <button onClick={onClose} className="min-h-11 min-w-11 text-[13px] text-muted">Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function PrimaryButton({ children, busy, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || busy}
      aria-busy={busy || undefined}
      className={`h-[54px] w-full rounded-[14px] bg-go text-[16px] font-semibold text-go-ink disabled:opacity-50 ${rest.className ?? ""}`}
    >
      {children}
    </button>
  );
}

export function GhostButton({ children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      className={`min-h-11 rounded-[12px] border border-line-2 px-4 text-[14px] font-medium text-fg disabled:opacity-50 ${rest.className ?? ""}`}
    >
      {children}
    </button>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

export function Divider() {
  return <div className="h-px w-full bg-line" />;
}

export function Notice({ tone = "info", children, action }: { tone?: "info" | "error" | "ok"; children: ReactNode; action?: ReactNode }) {
  const color = tone === "error" ? "#FCA5A5" : tone === "ok" ? "#C7F9DA" : "var(--color-sub)";
  return (
    <div role={tone === "error" ? "alert" : "status"} className="flex items-center justify-between gap-3 rounded-[12px] border border-line px-4 py-3 text-[13px]" style={{ color }}>
      <span>{children}</span>
      {action}
    </div>
  );
}

export function PoopLabel() {
  return <span role="img" aria-label="poop emoji">💩</span>;
}
