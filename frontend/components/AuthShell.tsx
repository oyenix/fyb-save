// File: frontend/components/AuthShell.tsx
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { Logo, ProgressBar } from "./ui";

/** Split layout for login / register. Redirects away if already logged in. */
export function AuthShell({ panelLine, children }: { panelLine: string; children: React.ReactNode }) {
  const { user } = useAuth();
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    if (user) router.replace(params.get("next") || "/dashboard");
  }, [user, router, params]);

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col px-5 py-8 md:px-12">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[420px] animate-fadeIn">{children}</div>
        </div>
      </div>
      <div className="rays relative hidden flex-col items-center justify-center overflow-hidden border-l border-gold/25 bg-black/30 p-12 lg:flex">
        <div className="relative flex flex-col items-center">
          <SavingsMock />
          <p className="mt-10 max-w-sm text-center font-display text-xl font-semibold uppercase tracking-[0.08em] text-gold">{panelLine}</p>
        </div>
      </div>
    </div>
  );
}

export function PasswordStrength({ value }: { value: string }) {
  let score = 0;
  if (value.length >= 8) score++;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score++;
  if (/\d/.test(value)) score++;
  if (/[^A-Za-z0-9]/.test(value) || value.length >= 14) score++;
  const colors = ["bg-danger", "bg-warn", "bg-yellow-400", "bg-brand"];
  const labels = ["Weak", "Fair", "Good", "Strong"];
  if (!value) return null;
  return (
    <div className="mt-2">
      <div className="flex gap-1.5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`h-1.5 flex-1 rounded-full ${i < score ? colors[Math.max(0, score - 1)] : "bg-line"}`} />
        ))}
      </div>
      <p className="mt-1 text-xs text-muted">{labels[Math.max(0, score - 1)]}</p>
    </div>
  );
}

/** Decorative card for the login / register panel. */
function SavingsMock() {
  return (
    <div className="card w-[340px] p-7 shadow-lift">
      <p className="eyebrow">My FYB goal</p>
      <p className="mt-2 font-display text-2xl font-bold uppercase">Dinner outfit</p>
      <p className="num mt-4 text-3xl font-bold">
        ₦32,500 <span className="text-base font-semibold text-muted">of ₦50,000</span>
      </p>
      <ProgressBar value={65} className="mt-3 h-4" />
      <div className="mt-5 flex items-center justify-between rounded-[4px] border border-gold/20 bg-black/20 p-3">
        <span className="text-sm font-bold">FYB dues 2027</span>
        <span className="rounded-[3px] bg-gold-tint px-2 py-0.5 text-xs font-semibold text-gold-dark">₦15k / ₦25k</span>
      </div>
    </div>
  );
}
