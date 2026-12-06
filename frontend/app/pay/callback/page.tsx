// File: frontend/app/pay/callback/page.tsx
"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { MembersOnly, SiteHeader } from "@/components/SiteHeader";
import { Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { naira } from "@/lib/format";
import { useTitle } from "@/lib/hooks";
import type { Payment } from "@/lib/types";

const POLL_MS = 3000;
const GIVE_UP_MS = 3 * 60 * 1000;

/** Where Bachs sends people after paying. Waits until the payment is confirmed. */
export default function PayCallbackPage() {
  return (
    <>
      <SiteHeader />
      <MembersOnly>
        <Suspense fallback={null}>
          <Callback />
        </Suspense>
      </MembersOnly>
    </>
  );
}

function Callback() {
  useTitle("Payment · FYBSave");
  // Bachs may glue "?checkout_id=..." onto our tx_ref; the API handles that.
  const raw = useSearchParams().toString().replace(/^tx_ref=/, "");
  const ref = decodeURIComponent(raw);
  const [pay, setPay] = useState<Payment | null>(null);
  const [error, setError] = useState("");
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!ref) return setError("Missing payment reference.");
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const p = await api<Payment>(`/payments/${encodeURIComponent(ref)}`, { auth: true });
        setPay(p);
        if (p.status !== "pending") return;
      } catch (e) {
        setError((e as Error).message);
        return;
      }
      if (Date.now() - started > GIVE_UP_MS) return setSlow(true);
      timer = setTimeout(check, POLL_MS);
    };
    check();
    return () => clearTimeout(timer);
  }, [ref]);

  const back = pay?.goal_id ? `/goals/${pay.goal_id}` : pay?.pot_id ? `/pots/${pay.pot_id}` : "/dashboard";

  return (
    <main className="container-x flex max-w-[520px] justify-center py-16">
      <div className="card w-full p-8 text-center">
        {error ? (
          <>
            <XCircle className="mx-auto h-14 w-14 text-danger" />
            <h1 className="h3 mt-4">We couldn&apos;t find this payment</h1>
            <p className="mt-2 text-muted">{error}</p>
          </>
        ) : !pay || pay.status === "pending" ? (
          <>
            <Spinner className="mx-auto h-12 w-12" />
            <h1 className="h3 mt-4">Confirming your payment…</h1>
            <p className="mt-2 text-muted">
              {slow ? "This is taking longer than usual. If you were charged, it will show up shortly; you can leave this page." : "This usually takes a few seconds."}
            </p>
          </>
        ) : pay.status === "successful" ? (
          <>
            <CheckCircle2 className="mx-auto h-14 w-14 text-brand-dark" />
            <h1 className="h3 mt-4">{naira(pay.amount_naira)} received!</h1>
            <p className="mt-2 text-muted">{pay.goal_id ? "It's been added to your savings goal." : "It's been added to your pot payment."}</p>
          </>
        ) : (
          <>
            <XCircle className="mx-auto h-14 w-14 text-danger" />
            <h1 className="h3 mt-4">Payment didn&apos;t go through</h1>
            <p className="mt-2 text-muted">You weren&apos;t charged. You can try again.</p>
          </>
        )}
        <Link href={back} className="btn btn-primary mt-6">
          {pay?.goal_id ? "Back to my goal" : pay?.pot_id ? "Back to the pot" : "My savings"}
        </Link>
      </div>
    </main>
  );
}
