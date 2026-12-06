// File: frontend/app/goals/[goalId]/page.tsx
"use client";

import { ArrowLeft, Lock, Unlock } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { PayForm, PaymentList, PayoutList, WithdrawForm, money } from "@/components/MoneyForms";
import { MembersOnly, SiteHeader } from "@/components/SiteHeader";
import { EmptyState, ProgressBar } from "@/components/ui";
import { api } from "@/lib/api";
import { fmtDay, naira } from "@/lib/format";
import { useFetch, useTitle } from "@/lib/hooks";
import type { GoalDetail } from "@/lib/types";

export default function GoalPage() {
  return (
    <>
      <SiteHeader />
      <MembersOnly>
        <Goal />
      </MembersOnly>
    </>
  );
}

function Goal() {
  const { goalId } = useParams<{ goalId: string }>();
  const { data: g, loading, error, refresh } = useFetch<GoalDetail>(() => api<GoalDetail>(`/goals/${goalId}`, { auth: true }), [goalId]);
  const [withdrawing, setWithdrawing] = useState(false);
  useTitle(g ? `${g.title} · FYBSave` : null);

  if (loading) return <div className="container-x py-10"><div className="skeleton h-64 rounded-[20px]" /></div>;
  if (error || !g) return <div className="container-x py-10"><EmptyState icon={<Lock className="h-6 w-6" />} title="Goal not found" action={<Link href="/dashboard" className="btn btn-primary">Back</Link>} /></div>;

  const balance = money(g.balance_naira);
  const left = Math.max(money(g.target_naira) - money(g.saved_naira), 0);

  return (
    <main className="container-x grid gap-6 py-10 lg:grid-cols-[1fr_400px]">
      <div className="space-y-6">
        <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> My savings
        </Link>
        <div className="card p-6 md:p-8">
          <div className="flex items-start justify-between gap-3">
            <h1 className="h2">{g.title}</h1>
            <span className={`flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${g.unlocked ? "border-jade/40 bg-jade-tint text-jade" : "border-line bg-paper text-muted"}`}>
              {g.unlocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              {g.unlocked ? "Unlocked" : "Locked"}
            </span>
          </div>
          <p className="num foil mt-6 text-4xl font-bold md:text-5xl">{naira(g.saved_naira)}</p>
          <p className="mt-1 text-muted">saved of {naira(g.target_naira)} target</p>
          <ProgressBar value={g.progress_percent} className="mt-5 h-5" />
          <div className="mt-3 flex flex-wrap justify-between gap-2 text-sm font-medium text-muted">
            <span>{g.progress_percent}%</span>
            <span>{left > 0 ? `${naira(left)} to go` : "Target reached 🎉"}</span>
          </div>
          {g.unlock_date && <p className="mt-4 text-sm">Unlock date: <span className="font-semibold">{fmtDay(g.unlock_date)}</span></p>}
          {money(g.saved_naira) !== balance && (
            <p className="mt-2 text-sm">Available to withdraw: <span className="num font-semibold">{naira(balance)}</span></p>
          )}
        </div>

        <section className="card p-6">
          <h2 className="h3">Deposits</h2>
          <PaymentList items={g.deposits} empty="No deposits yet. Make your first one." />
        </section>
        {g.payouts.length > 0 && (
          <section className="card p-6">
            <h2 className="h3">Withdrawals</h2>
            <PayoutList items={g.payouts} />
          </section>
        )}
      </div>

      <aside className="space-y-6">
        <div className="card p-6">
          <h2 className="h3">Save now</h2>
          <p className="mt-1 text-sm text-muted">Any amount from ₦100. Every bit counts.</p>
          <div className="mt-4">
            <PayForm
              endpoint={`/goals/${g.id}/deposit`}
              button="Save"
              quick={[1000, 2000, 5000].map((a) => ({ label: naira(a, 0), amount: a }))}
            />
          </div>
        </div>

        <div className="card p-6">
          <h2 className="h3">Withdraw</h2>
          {!g.unlocked ? (
            <p className="mt-2 flex items-start gap-2 text-sm text-muted">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" /> {g.locked_reason}.
            </p>
          ) : balance < 100 ? (
            <p className="mt-2 text-sm text-muted">Nothing to withdraw right now.</p>
          ) : withdrawing ? (
            <div className="mt-4">
              <WithdrawForm
                endpoint={`/goals/${g.id}/withdraw`}
                balance={balance}
                onDone={() => {
                  setWithdrawing(false);
                  refresh();
                }}
              />
            </div>
          ) : (
            <>
              <p className="mt-2 text-sm text-muted">Your goal is unlocked. Withdraw the whole balance to your bank.</p>
              <button className="btn btn-primary mt-4 w-full" onClick={() => setWithdrawing(true)}>
                Withdraw {naira(balance)}
              </button>
            </>
          )}
        </div>
      </aside>
    </main>
  );
}
