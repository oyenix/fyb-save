// File: frontend/app/pots/[potId]/page.tsx
"use client";

import { CheckCircle2, Copy, FileDown, Share2, Users } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { PayForm, PaymentList, PayoutList, WithdrawForm, money } from "@/components/MoneyForms";
import { SiteHeader } from "@/components/SiteHeader";
import { useToast } from "@/components/Toast";
import { EmptyState, ProgressBar, Spinner } from "@/components/ui";
import { API_URL, api, getToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDay, naira } from "@/lib/format";
import { useFetch, useTitle } from "@/lib/hooks";
import type { PotDetail } from "@/lib/types";

/** Public page: anyone with the link sees the pot and who has paid; members pay here. */
export default function PotPage() {
  const { potId } = useParams<{ potId: string }>();
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();
  const [withdrawing, setWithdrawing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const { data: p, loading, error, refresh } = useFetch<PotDetail>(
    authLoading ? null : () => api<PotDetail>(`/pots/${potId}`),
    [potId, authLoading, user?.id]
  );
  useTitle(p ? `${p.title} · FYBSave` : null);

  if (loading || authLoading)
    return (
      <>
        <SiteHeader />
        <div className="container-x py-10"><div className="skeleton h-64 rounded-[20px]" /></div>
      </>
    );
  if (error || !p)
    return (
      <>
        <SiteHeader />
        <div className="container-x py-10">
          <EmptyState icon={<Users className="h-6 w-6" />} title="Pot not found" text="Check the link you were sent." />
        </div>
      </>
    );

  const amount = money(p.amount_naira);
  const remaining = p.my_remaining_naira != null ? money(p.my_remaining_naira) : amount;
  const myPct = p.my_paid_naira != null ? (money(p.my_paid_naira) / amount) * 100 : 0;
  const link = typeof window !== "undefined" ? window.location.href.split("?")[0] : "";

  /** Organizer: download the list of everyone in the pot (paid in full, part paid, not paid) as a PDF. */
  async function downloadPdf() {
    setDownloading(true);
    try {
      const res = await fetch(`${API_URL}/pots/${p!.id}/report.pdf`, { headers: { Authorization: `Bearer ${getToken()}` } });
      if (!res.ok) throw new Error("Couldn't create the PDF. Please try again.");
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] || "pot-payments.pdf";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setDownloading(false);
    }
  }

  function share() {
    const text = `Pay your ${p!.title} (${naira(amount, 0)}) in instalments on FYBSave: ${link}`;
    if (navigator.share) navigator.share({ title: p!.title, text, url: link }).catch(() => {});
    else navigator.clipboard?.writeText(text).then(() => toast("Link copied"));
  }

  return (
    <>
      <SiteHeader />
      <main className="container-x grid gap-6 py-10 lg:grid-cols-[1fr_400px]">
        <div className="space-y-6">
          <div className="card p-6 md:p-8">
            <p className="eyebrow">Collected by {p.organizer_name}</p>
            <h1 className="h2 foil mt-3">{p.title}</h1>
            {p.description && <p className="mt-2 text-muted">{p.description}</p>}
            <div className="mt-6 flex flex-wrap gap-3">
              <span className="sticker border-gold/40 bg-gold-tint text-gold-dark">{naira(amount, 0)} per person</span>
              {p.deadline && <span className="sticker border-line text-muted">Pay by {fmtDay(p.deadline)}</span>}
            </div>
            <div className="mt-6 grid grid-cols-3 gap-3 text-center">
              <Stat label="Collected" value={naira(p.collected_naira, 0)} />
              <Stat label="Members" value={String(p.member_count)} />
              <Stat label="Paid in full" value={String(p.paid_in_full_count)} />
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              <button className="btn btn-secondary btn-sm" onClick={share}>
                <Share2 className="h-4 w-4" /> Share with your class
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(link).then(() => toast("Link copied"))}>
                <Copy className="h-4 w-4" /> Copy link
              </button>
            </div>
          </div>

          <section className="card p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="h3">Who has paid</h2>
              {p.is_organizer && (
                <button className="btn btn-secondary btn-sm" onClick={downloadPdf} disabled={downloading}>
                  {downloading ? <Spinner className="h-4 w-4" /> : <FileDown className="h-4 w-4" />} Download PDF
                </button>
              )}
            </div>
            {!p.members.length ? (
              <p className="py-6 text-center text-sm text-muted">Nobody has paid yet. Be the first!</p>
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {p.members.map((m) => (
                  <li key={m.user_id} className="py-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-2 font-semibold">
                        {m.done && <CheckCircle2 className="h-4 w-4 shrink-0 text-brand" />}
                        <span className="truncate">{m.full_name}</span>
                      </span>
                      <span className="num shrink-0 text-sm font-bold">
                        {naira(m.paid_naira, 0)} <span className="font-medium text-muted">/ {naira(amount, 0)}</span>
                      </span>
                    </div>
                    <ProgressBar value={(money(m.paid_naira) / amount) * 100} color={m.done ? "bg-brand" : "bg-jade"} className="mt-2 h-2" />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {p.is_organizer && (
            <>
              <section className="card p-6">
                <h2 className="h3">All instalments</h2>
                <PaymentList items={p.payments || []} empty="No payments yet." showPayer />
              </section>
              {!!p.payouts?.length && (
                <section className="card p-6">
                  <h2 className="h3">Your withdrawals</h2>
                  <PayoutList items={p.payouts} />
                </section>
              )}
            </>
          )}
        </div>

        <aside className="space-y-6">
          {p.is_organizer && (
            <div className="card p-6 ring-1 ring-gold/30">
              <p className="eyebrow">Your treasury</p>
              <h2 className="h3 mt-1">Collected money</h2>
              <p className="num foil mt-2 text-3xl font-bold">{naira(p.balance_naira)}</p>
              <p className="text-sm text-muted">available to withdraw</p>
              {withdrawing ? (
                <div className="mt-4">
                  <WithdrawForm
                    endpoint={`/pots/${p.id}/withdraw`}
                    balance={money(p.balance_naira)}
                    allowPartial
                    onDone={() => {
                      setWithdrawing(false);
                      refresh();
                    }}
                  />
                </div>
              ) : (
                <button className="btn btn-primary mt-4 w-full" disabled={money(p.balance_naira) < 100} onClick={() => setWithdrawing(true)}>
                  Withdraw
                </button>
              )}
            </div>
          )}

          <div className="card p-6">
            <h2 className="h3">Your payment</h2>
            {!user ? (
              <>
                <p className="mt-2 text-sm text-muted">Log in or create a free account to pay. Your instalments are saved to your account.</p>
                <div className="mt-4 flex flex-col gap-2">
                  <Link href={`/register?next=/pots/${p.id}`} className="btn btn-primary">
                    Create an account
                  </Link>
                  <Link href={`/login?next=/pots/${p.id}`} className="btn btn-secondary">
                    Log in
                  </Link>
                </div>
              </>
            ) : remaining <= 0 ? (
              <p className="mt-3 flex items-center gap-2 rounded-[3px] bg-brand-tint px-4 py-3 font-semibold text-brand-dark">
                <CheckCircle2 className="h-5 w-5" /> You&apos;ve paid in full. Thank you!
              </p>
            ) : (
              <>
                {p.my_paid_naira != null && (
                  <>
                    <p className="num mt-3 text-2xl font-bold">
                      {naira(p.my_paid_naira, 0)} <span className="text-base font-semibold text-muted">of {naira(amount, 0)}</span>
                    </p>
                    <ProgressBar value={myPct} color="bg-jade" className="mt-2 h-3" />
                  </>
                )}
                <p className="mt-3 text-sm text-muted">{naira(remaining)} left. Pay any amount from ₦1,000.</p>
                <div className="mt-4">
                  <PayForm
                    endpoint={`/pots/${p.id}/pay`}
                    max={remaining}
                    min={1000}
                    button="Pay instalment"
                    quick={[
                      ...(remaining >= 2000 ? [{ label: "Half", amount: Math.round(remaining / 2) }] : []),
                      { label: `All ${naira(remaining, 0)}`, amount: remaining },
                    ]}
                  />
                </div>
              </>
            )}
            {!!p.my_payments.length && (
              <div className="mt-6 border-t border-line pt-4">
                <p className="text-sm font-bold">Your instalments</p>
                <PaymentList items={p.my_payments} empty="" />
              </div>
            )}
          </div>
        </aside>
      </main>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[4px] border border-gold/20 bg-black/20 p-3">
      <p className="num text-xl font-bold md:text-2xl">{value}</p>
      <p className="text-xs font-semibold text-muted">{label}</p>
    </div>
  );
}