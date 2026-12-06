// File: frontend/app/goals/new/page.tsx
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MembersOnly, SiteHeader } from "@/components/SiteHeader";
import { Field, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useTitle } from "@/lib/hooks";
import type { Goal } from "@/lib/types";

export default function NewGoalPage() {
  return (
    <>
      <SiteHeader />
      <MembersOnly>
        <NewGoal />
      </MembersOnly>
    </>
  );
}

function NewGoal() {
  useTitle("New goal · FYBSave");
  const router = useRouter();
  const [form, setForm] = useState({ title: "", target: "", unlock: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (form.title.trim().length < 2) errs.title = "Give your goal a name.";
    const t = Number(form.target);
    if (!(t >= 100)) errs.target = "The target must be at least ₦100.";
    if (form.unlock && form.unlock < tomorrow) errs.unlock = "Pick a date in the future.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const g = await api<Goal>("/goals", {
        method: "POST",
        auth: true,
        body: { title: form.title.trim(), target_naira: Number(t.toFixed(2)), unlock_date: form.unlock || null },
      });
      router.push(`/goals/${g.id}`);
    } catch (err) {
      setErrors({ form: (err as Error).message });
      setBusy(false);
    }
  }

  return (
    <main className="container-x max-w-[640px] py-10">
      <h1 className="h2">New savings goal</h1>
      <p className="mt-2 text-muted">Your money stays locked until you reach the target, or until your unlock date if you set one.</p>
      <form onSubmit={submit} noValidate className="card mt-8 space-y-5 p-6 md:p-8">
        <Field label="What are you saving for?" htmlFor="g-title" error={errors.title}>
          <input id="g-title" className="input" placeholder="e.g. FYB dinner outfit" value={form.title} onChange={set("title")} />
        </Field>
        <Field label="Target (₦)" htmlFor="g-target" error={errors.target}>
          <input id="g-target" type="number" inputMode="decimal" className="input num" placeholder="50000" value={form.target} onChange={set("target")} />
        </Field>
        <Field
          label="Unlock date (optional)"
          htmlFor="g-unlock"
          error={errors.unlock}
          helper="If you haven't reached the target by this day, you can still withdraw what you've saved."
        >
          <input id="g-unlock" type="date" min={tomorrow} className="input" value={form.unlock} onChange={set("unlock")} />
        </Field>
        {errors.form && <p className="rounded-[3px] border border-danger/40 bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{errors.form}</p>}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link href="/dashboard" className="btn btn-secondary">
            Cancel
          </Link>
          <button className="btn btn-primary" disabled={busy}>
            {busy && <Spinner className="h-4 w-4" />} Create goal
          </button>
        </div>
      </form>
    </main>
  );
}
