// File: frontend/components/MoneyForms.tsx
"use client";

import { CheckCircle2, CreditCard, Landmark, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { fmtDate, naira } from "@/lib/format";
import type { Bank, Money, Payment, Payout, PayResponse } from "@/lib/types";
import { useToast } from "./Toast";
import { Field, Spinner } from "./ui";

const MIN = 100;

/** The charge for Bachs (3%), from the API. FYBSave itself takes nothing. */
function useFeePercent() {
  const [fee, setFee] = useState<number | null>(null);
  useEffect(() => {
    api<{ payment_fee_percent: number }>("/settings")
      .then((s) => setFee(s.payment_fee_percent))
      .catch(() => setFee(3));
  }, []);
  return fee;
}

/* ── Pay into a goal or pot ─────────────────────────────────────────────── */
export function PayForm({
  endpoint,
  max,
  quick = [],
  label = "Amount (₦)",
  button = "Pay",
  min = MIN,
}: {
  endpoint: string;
  max?: number;
  quick?: { label: string; amount: number }[];
  label?: string;
  button?: string;
  /** smallest payment allowed (₦100 for goals, ₦1,000 for pots) */
  min?: number;
}) {
  const feePct = useFeePercent();
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const value = Number(amount);
  const fee = feePct != null && value > 0 ? Math.ceil(value * feePct) / 100 : 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!amount || !Number.isFinite(value) || value <= 0) return setError("Enter an amount.");
    if (value < min && !(max != null && value === max)) return setError(`The smallest payment is ${naira(min, 0)}.`);
    if (max != null && max - value > 0 && max - value < min)
      return setError(`That would leave less than ${naira(min, 0)}. Pay all ${naira(max)}, or at most ${naira(max - min)}.`);
    if (max != null && value > max) return setError(`You only have ${naira(max)} left to pay.`);
    if (!/^\d+(\.\d{1,2})?$/.test(amount.trim())) return setError("Use at most 2 decimal places.");
    setBusy(true);
    setError("");
    try {
      const res = await api<PayResponse>(endpoint, { method: "POST", auth: true, body: { amount_naira: Number(value.toFixed(2)) } });
      window.location.href = res.payment_link;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label={label} htmlFor="pay-amount" error={error}>
        <div className="relative">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-semibold text-muted">₦</span>
          <input
            id="pay-amount"
            type="number"
            inputMode="decimal"
            min={min}
            max={max}
            step="any"
            className={`input num pl-9 ${error ? "input-error" : ""}`}
            placeholder="5000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
      </Field>
      {quick.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {quick.map((q) => (
            <button key={q.label} type="button" className="btn btn-secondary btn-sm" onClick={() => setAmount(String(q.amount))}>
              {q.label}
            </button>
          ))}
        </div>
      )}
      {value > 0 && feePct != null && (
        <p className="rounded-[2px] border border-gold/25 bg-gold-tint px-4 py-3 text-sm">
          You pay <span className="num font-bold">{naira(value + fee)}</span>
          {fee > 0 && (
            <span className="text-muted">
              {" "}
              ({naira(value)} + {naira(fee)} Bachs charge of {feePct}%. FYBSave takes nothing.)
            </span>
          )}
        </p>
      )}
      <button className="btn btn-primary w-full" disabled={busy}>
        {busy ? <Spinner className="h-5 w-5" /> : <CreditCard className="h-5 w-5" />} {button}
      </button>
      <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
        <Lock className="h-3.5 w-3.5" /> Secure payment by Bachs (card or bank transfer)
      </p>
    </form>
  );
}

/* ── Withdraw to a bank account ─────────────────────────────────────────── */
export function WithdrawForm({
  endpoint,
  balance,
  allowPartial = false,
  onDone,
}: {
  endpoint: string;
  balance: number;
  /** pots can withdraw part of the balance; goals always withdraw it all */
  allowPartial?: boolean;
  onDone: () => void;
}) {
  const toast = useToast();
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [bank, setBank] = useState("");
  const [account, setAccount] = useState("");
  const [name, setName] = useState("");
  const [looking, setLooking] = useState(false);
  const [amount, setAmount] = useState(String(balance));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Bank[]>("/banks", { auth: true })
      .then(setBanks)
      .catch((e) => setError((e as Error).message));
  }, []);

  useEffect(() => {
    setName("");
    if (!bank || !/^\d{10}$/.test(account)) return;
    let live = true;
    setLooking(true);
    api<{ account_name: string }>("/banks/resolve", { method: "POST", auth: true, body: { bank_code: bank, account_number: account } })
      .then((r) => live && setName(r.account_name))
      .catch((e) => live && setError((e as Error).message))
      .finally(() => live && setLooking(false));
    return () => {
      live = false;
    };
  }, [bank, account]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = allowPartial ? Number(amount) : balance;
    if (!name) return setError("Pick your bank and enter a valid 10-digit account number.");
    if (!(v >= MIN)) return setError(`The smallest withdrawal is ${naira(MIN, 0)}.`);
    if (v > balance) return setError(`You can withdraw at most ${naira(balance)}.`);
    setBusy(true);
    setError("");
    try {
      await api(endpoint, {
        method: "POST",
        auth: true,
        body: { bank_code: bank, account_number: account, ...(allowPartial ? { amount_naira: Number(v.toFixed(2)) } : {}) },
      });
      toast(`${naira(v)} is on its way to ${name}`);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Bank" htmlFor="wd-bank">
        <select id="wd-bank" className="input" value={bank} onChange={(e) => setBank(e.target.value)} disabled={!banks}>
          <option value="">{banks ? "Choose your bank" : "Loading banks…"}</option>
          {banks?.map((b) => (
            <option key={b.code} value={b.code}>
              {b.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Account number" htmlFor="wd-acct">
        <input
          id="wd-acct"
          inputMode="numeric"
          maxLength={10}
          className="input num"
          placeholder="0123456789"
          value={account}
          onChange={(e) => setAccount(e.target.value.replace(/\D/g, ""))}
        />
      </Field>
      {(looking || name) && (
        <p className="flex items-center gap-2 rounded-[3px] border border-brand/20 bg-brand-tint px-4 py-3 text-sm font-semibold text-brand">
          {looking ? <Spinner className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          {looking ? "Checking account…" : name}
        </p>
      )}
      {allowPartial && (
        <Field label="Amount (₦)" htmlFor="wd-amount" helper={`Available: ${naira(balance)}`}>
          <input
            id="wd-amount"
            type="number"
            inputMode="decimal"
            className="input num"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
      )}
      {error && <p className="rounded-[3px] border border-danger/40 bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{error}</p>}
      <button className="btn btn-primary w-full" disabled={busy || !name}>
        {busy ? <Spinner className="h-5 w-5" /> : <Landmark className="h-5 w-5" />} Withdraw{" "}
        {allowPartial ? naira(Number(amount) || 0) : naira(balance)}
      </button>
    </form>
  );
}

/* ── History lists ──────────────────────────────────────────────────────── */
const PAY_PILL: Record<string, string> = { successful: "border-jade/40 bg-jade-tint text-jade", pending: "border-line bg-paper text-muted", failed: "border-danger/30 bg-danger/5 text-danger" };
const PAYOUT_PILL: Record<string, string> = { completed: "border-jade/40 bg-jade-tint text-jade", processing: "border-gold/40 bg-gold-tint text-gold-dark", failed: "border-danger/30 bg-danger/5 text-danger" };

export function Pill({ text, cls }: { text: string; cls: string }) {
  return (
    <span className={`whitespace-nowrap rounded-[2px] border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${cls}`}>
      {text}
    </span>
  );
}

export function PaymentList({ items, empty, showPayer = false }: { items: Payment[]; empty: string; showPayer?: boolean }) {
  if (!items.length) return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {items.map((p) => (
        <li key={p.tx_ref} className="flex items-center justify-between gap-3 py-3">
          <span className="min-w-0">
            {showPayer && p.payer_name && <span className="block truncate font-semibold">{p.payer_name}</span>}
            <span className="block text-sm text-muted">{fmtDate(p.paid_at || p.created_at)}</span>
          </span>
          <span className="flex shrink-0 items-center gap-3">
            <span className="num font-bold">{naira(p.amount_naira)}</span>
            <Pill text={p.status === "successful" ? "paid" : p.status} cls={PAY_PILL[p.status] || "border-line"} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function PayoutList({ items }: { items: Payout[] }) {
  if (!items.length) return null;
  return (
    <ul className="divide-y divide-line">
      {items.map((p) => (
        <li key={p.id} className="flex items-center justify-between gap-3 py-3">
          <span className="min-w-0">
            <span className="block truncate font-semibold">
              {p.account_name} · {p.bank_name || "Bank"} ••••{p.account_number.slice(-4)}
            </span>
            <span className="block text-sm text-muted">
              {fmtDate(p.created_at)}
              {p.status === "failed" && p.failure_reason ? ` · ${p.failure_reason}. The money is back in your balance.` : ""}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-3">
            <span className="num font-bold">{naira(p.amount_naira)}</span>
            <Pill text={p.status} cls={PAYOUT_PILL[p.status] || "border-line"} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function money(v: Money | null | undefined): number {
  return Number(v ?? 0);
}