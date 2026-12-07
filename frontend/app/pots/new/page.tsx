// File: frontend/app/pots/new/page.tsx
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MembersOnly, SiteHeader } from "@/components/SiteHeader";
import { Field, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useTitle } from "@/lib/hooks";
import type { Pot } from "@/lib/types";

export default function NewPotPage() {
  return (
    <>
      <SiteHeader />
      <MembersOnly>
        <NewPot />
      </MembersOnly>
    </>
  );
}

function NewPot() {
  useTitle("New pot · FYBSave");
  const router = useRouter();
  const [form, setForm] = useState({ title: "", description: "", amount: "", deadline: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (form.title.trim().length < 2) errs.title = "Give the pot a name.";
    const a = Number(form.amount);
    if (!(a >= 1000)) errs.amount = "The amount must be at least ₦1,000.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const p = await api<Pot>("/pots", {
        method: "POST",
        auth: true,
        body: {
          title: form.title.trim(),
          description: form.description.trim() || null,
          amount_naira: Number(a.toFixed(2)),
          deadline: form.deadline || null,
        },
      });
      router.push(`/pots/${p.id}`);
    } catch (err) {
      setErrors({ form: (err as Error).message });
      setBusy(false);
    }
  }

  return (
    <main className="container-x max-w-[640px] py-10">
      <h1 className="h2">New class pot</h1>
      <p className="mt-2 text-muted">Ask everyone for the same amount. They pay in instalments, and you withdraw what&apos;s collected.</p>
      <form onSubmit={submit} noValidate className="card mt-8 space-y-5 p-6 md:p-8">
        <Field label="Name" htmlFor="p-title" error={errors.title}>
          <input id="p-title" className="input" placeholder="e.g. CSC FYB Dues 2027" value={form.title} onChange={set("title")} />
        </Field>
        <Field label="What's it for? (optional)" htmlFor="p-desc">
          <textarea id="p-desc" maxLength={1000} className="input" placeholder="Dinner, shirts, souvenirs…" value={form.description} onChange={set("description")} />
        </Field>
        <Field label="Amount per person (₦)" htmlFor="p-amount" error={errors.amount}>
          <input id="p-amount" type="number" inputMode="decimal" className="input num" placeholder="25000" value={form.amount} onChange={set("amount")} />
        </Field>
        <Field label="Pay by (optional)" htmlFor="p-deadline" helper="Shown to members as a reminder. Payments still work after it.">
          <input id="p-deadline" type="date" className="input" value={form.deadline} onChange={set("deadline")} />
        </Field>
        {errors.form && <p className="rounded-[3px] border border-danger/40 bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{errors.form}</p>}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link href="/dashboard" className="btn btn-secondary">
            Cancel
          </Link>
          <button className="btn btn-primary" disabled={busy}>
            {busy && <Spinner className="h-4 w-4" />} Create pot
          </button>
        </div>
      </form>
    </main>
  );
}