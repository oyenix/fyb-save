// File: frontend/app/page.tsx
import { CalendarCheck, FileDown, Lock, PiggyBank, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { ProgressBar, Sunburst } from "@/components/ui";

export default function Home() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main>
        {/* ── Hero ── */}
        <section className="rays border-b border-gold/20">
          <div className="container-x grid items-center gap-14 py-16 md:py-24 lg:grid-cols-[1.15fr_1fr]">
            <div className="text-center lg:text-left">
              <p className="eyebrow">The Final Year Bash fund</p>
              <h1 className="h1 mt-6">
                <span className="foil">Save for your FYB</span>
                <span className="mt-2 block text-[26px] font-medium normal-case tracking-[0.04em] text-ink md:text-[34px]">
                  one small payment at a time.
                </span>
              </h1>
              <div className="ornament mx-auto mt-8 max-w-xs lg:mx-0">
                <span className="text-xs">◆</span>
              </div>
              <p className="mx-auto mt-6 max-w-xl text-lg text-muted lg:mx-0">
                Set a target for your dinner outfit, or pay your class dues in instalments. No fees from us. Each
                payment just has a 3% Bachs charge added on top.
              </p>
              <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
                <Link href="/register" className="btn btn-primary">
                  <Sparkles className="h-4 w-4" /> Start saving
                </Link>
                <Link href="/login" className="btn btn-secondary">
                  I have an account
                </Link>
              </div>
            </div>

            {/* Showcase card */}
            <div className="relative mx-auto w-full max-w-[420px]">
              <div className="absolute -inset-6 rounded-full bg-gold/10 blur-3xl" />
              <div className="card relative p-8">
                <div className="flex items-center justify-between">
                  <p className="eyebrow">My FYB goal</p>
                  <Sunburst className="h-8 w-8 animate-spinSlow" />
                </div>
                <p className="mt-4 font-display text-2xl font-bold uppercase tracking-[0.06em]">Dinner outfit</p>
                <p className="num foil mt-5 text-5xl font-bold">₦32,500</p>
                <p className="mt-1 text-sm text-muted">saved of ₦50,000 · unlocks 30 Jun</p>
                <ProgressBar value={65} className="mt-5 h-3" />
                <div className="mt-6 flex items-center justify-between rounded-[2px] border border-gold/20 bg-black/25 p-3">
                  <span className="font-display text-xs font-semibold uppercase tracking-[0.14em]">FYB dues 2027</span>
                  <span className="sticker border-jade/40 bg-jade-tint text-jade">₦15k / ₦25k</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Features ── */}
        <section className="container-x py-20">
          <div className="text-center">
            <p className="eyebrow">Two ways to save</p>
            <h2 className="h2 mt-4">Built for the class of ’27</h2>
          </div>
          <div className="mt-12 grid gap-8 md:grid-cols-2">
            <Feature
              icon={<PiggyBank className="h-7 w-7" />}
              title="My savings goal"
              text="Pick a target and save any amount from ₦100 whenever you can."
              points={[
                [<Lock key="l" className="h-4 w-4" />, "Locked until you reach your target or your date, so you don't spend it early."],
                [<Sparkles key="s" className="h-4 w-4" />, "Then withdraw the whole balance straight to your bank."],
              ]}
            />
            <Feature
              icon={<Users className="h-7 w-7" />}
              title="Class contributions"
              text="Create a pot, like ₦25,000 FYB dues per person, and share the link."
              points={[
                [<CalendarCheck key="c" className="h-4 w-4" />, "Classmates pay in instalments and everyone sees who has paid."],
                [<FileDown key="f" className="h-4 w-4" />, "The organizer withdraws the money and downloads the list as a PDF."],
              ]}
            />
          </div>
        </section>

        {/* ── How it works ── */}
        <section className="border-y border-gold/20 bg-black/20">
          <div className="container-x py-20">
            <div className="text-center">
              <p className="eyebrow">How it works</p>
              <h2 className="h2 mt-4">Three steps to the bash</h2>
            </div>
            <ol className="mt-12 grid gap-6 md:grid-cols-3">
              {[
                ["I", "Create your account", "It's free. Your goals and pot payments live in one place."],
                ["II", "Save or pay in bits", "Card or bank transfer through Bachs, from ₦100 at a time."],
                ["III", "Celebrate", "Withdraw when your goal unlocks, or when the class pot is full."],
              ].map(([n, t, d]) => (
                <li key={n} className="text-center">
                  <span className="mx-auto flex h-14 w-14 rotate-45 items-center justify-center border border-gold/60 bg-card">
                    <span className="foil -rotate-45 font-display text-lg font-bold">{n}</span>
                  </span>
                  <p className="mt-6 font-display text-lg font-semibold uppercase tracking-[0.08em]">{t}</p>
                  <p className="mx-auto mt-2 max-w-xs text-muted">{d}</p>
                </li>
              ))}
            </ol>
            <div className="mt-14 text-center">
              <Link href="/register" className="btn btn-primary">
                <Sparkles className="h-4 w-4" /> Start saving
              </Link>
            </div>
          </div>
        </section>

        <footer className="py-10 text-center">
          <Sunburst className="mx-auto h-8 w-8 opacity-80" />
          <p className="mt-3 font-display text-xs uppercase tracking-[0.3em] text-muted">FYBSave · Payments secured by Bachs</p>
        </footer>
      </main>
    </div>
  );
}

function Feature({ icon, title, text, points }: { icon: React.ReactNode; title: string; text: string; points: [React.ReactNode, string][] }) {
  return (
    <div className="card card-hover p-9 text-center">
      <span className="emblem mx-auto h-16 w-16">{icon}</span>
      <h3 className="mt-7 font-display text-2xl font-bold uppercase tracking-[0.06em]">{title}</h3>
      <p className="mx-auto mt-3 max-w-sm text-muted">{text}</p>
      <div className="ornament mx-auto my-6 max-w-[180px]">
        <span className="text-[10px]">◆</span>
      </div>
      <ul className="mx-auto max-w-sm space-y-3 text-left text-sm">
        {points.map(([ic, t]) => (
          <li key={t} className="flex items-start gap-3">
            <span className="mt-0.5 text-gold">{ic}</span>
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}
