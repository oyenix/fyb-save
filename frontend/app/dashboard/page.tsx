// File: frontend/app/dashboard/page.tsx
"use client";

import { Plus, PiggyBank, Users } from "lucide-react";
import Link from "next/link";
import { money } from "@/components/MoneyForms";
import { MembersOnly, SiteHeader } from "@/components/SiteHeader";
import { EmptyState, ProgressBar } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDay, naira } from "@/lib/format";
import { useFetch, useTitle } from "@/lib/hooks";
import type { Goal, MyPots, Pot } from "@/lib/types";

export default function DashboardPage() {
  return (
    <>
      <SiteHeader />
      <MembersOnly>
        <Dashboard />
      </MembersOnly>
    </>
  );
}

function Dashboard() {
  useTitle("My savings · FYBSave");
  const { user } = useAuth();
  const goals = useFetch<Goal[]>(() => api<Goal[]>("/goals", { auth: true }), []);
  const pots = useFetch<MyPots>(() => api<MyPots>("/pots/mine", { auth: true }), []);
  const totalSaved = (goals.data || []).reduce((s, g) => s + money(g.balance_naira), 0);

  return (
    <main className="container-x space-y-12 py-10">
      <div>
        <p className="eyebrow">{greeting()}, {user?.full_name.split(" ")[0]}</p>
        <h1 className="h1 foil mt-3 !text-[36px] md:!text-[52px]">My savings</h1>
        {goals.data && goals.data.length > 0 && (
          <p className="mt-2 text-muted">
            You have <span className="num font-bold text-ink">{naira(totalSaved)}</span> saved across your goals.
          </p>
        )}
      </div>

      {/* ── Goals ── */}
      <section>
        <div className="flex items-center justify-between gap-3">
          <h2 className="h3 flex items-center gap-2">
            <PiggyBank className="h-6 w-6" /> My goals
          </h2>
          <Link href="/goals/new" className="btn btn-primary btn-sm">
            <Plus className="h-4 w-4" /> New goal
          </Link>
        </div>
        <div className="mt-4">
          {goals.loading ? (
            <div className="skeleton h-32 rounded-[20px]" />
          ) : !goals.data?.length ? (
            <EmptyState
              icon={<PiggyBank className="h-6 w-6" />}
              title="No goals yet"
              text="Set a target for your FYB and start saving toward it."
              action={
                <Link href="/goals/new" className="btn btn-primary">
                  Start a goal
                </Link>
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {goals.data.map((g) => (
                <Link key={g.id} href={`/goals/${g.id}`} className="card card-hover block p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-xl font-bold">{g.title}</h3>
                    <span
                      className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${g.unlocked ? "border-jade/40 bg-jade-tint text-jade" : "border-line bg-paper text-muted"}`}
                    >
                      {g.unlocked ? "Unlocked" : "Locked"}
                    </span>
                  </div>
                  <p className="num mt-3 text-2xl font-bold">
                    {naira(g.saved_naira, 0)} <span className="text-base font-semibold text-muted">of {naira(g.target_naira, 0)}</span>
                  </p>
                  <ProgressBar value={g.progress_percent} className="mt-3 h-3" />
                  {g.unlock_date && <p className="mt-2 text-sm text-muted">Unlocks {fmtDay(g.unlock_date)} at the latest</p>}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── Pots ── */}
      <section>
        <div className="flex items-center justify-between gap-3">
          <h2 className="h3 flex items-center gap-2">
            <Users className="h-6 w-6" /> Class pots
          </h2>
          <Link href="/pots/new" className="btn btn-secondary btn-sm">
            <Plus className="h-4 w-4" /> New pot
          </Link>
        </div>
        <div className="mt-4 space-y-6">
          {pots.loading ? (
            <div className="skeleton h-32 rounded-[20px]" />
          ) : !pots.data?.organizing.length && !pots.data?.joined.length ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title="No pots yet"
              text="Collecting money from your class? Start a pot and share the link. Paying into a classmate's pot? Open the link they sent you."
            />
          ) : (
            <>
              {!!pots.data?.organizing.length && <PotGroup title="I'm collecting" pots={pots.data.organizing} />}
              {!!pots.data?.joined.length && <PotGroup title="I'm paying" pots={pots.data.joined} />}
            </>
          )}
        </div>
      </section>
    </main>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function PotGroup({ title, pots }: { title: string; pots: Pot[] }) {
  return (
    <div>
      <p className="eyebrow mb-3">{title}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {pots.map((p) => {
          const mine = p.my_paid_naira != null;
          const pct = mine
            ? (money(p.my_paid_naira) / money(p.amount_naira)) * 100
            : p.member_count
              ? (p.paid_in_full_count / p.member_count) * 100
              : 0;
          return (
            <Link key={p.id} href={`/pots/${p.id}`} className="card card-hover block p-5">
              <h3 className="font-display text-xl font-bold">{p.title}</h3>
              <p className="text-sm text-muted">
                {naira(p.amount_naira, 0)} per person{p.deadline ? ` · by ${fmtDay(p.deadline)}` : ""}
              </p>
              {p.is_organizer ? (
                <p className="num mt-3 text-2xl font-bold">
                  {naira(p.collected_naira, 0)} <span className="text-base font-semibold text-muted">collected</span>
                </p>
              ) : (
                <p className="num mt-3 text-2xl font-bold">
                  {naira(p.my_paid_naira, 0)} <span className="text-base font-semibold text-muted">paid</span>
                </p>
              )}
              <ProgressBar value={pct} color="bg-jade" className="mt-3 h-3" />
              <p className="mt-2 text-sm text-muted">
                {p.is_organizer
                  ? `${p.paid_in_full_count} of ${p.member_count} paid in full`
                  : `${naira(p.my_remaining_naira)} left to pay`}
              </p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
