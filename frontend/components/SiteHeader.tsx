// File: frontend/components/SiteHeader.tsx
"use client";

import { LogOut } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { Logo } from "./ui";

/** Top bar on every page after the landing page. */
export function SiteHeader() {
  const { user, loading, signOut } = useAuth();
  const router = useRouter();
  return (
    <header className="sticky top-0 z-30 border-b-[3px] border-double border-gold/60 bg-paper/95 backdrop-blur">
      <div className="container-x flex h-16 items-center justify-between gap-4">
        <Logo href={user ? "/dashboard" : "/"} />
        {!loading &&
          (user ? (
            <div className="flex items-center gap-2">
              <Link href="/dashboard" className="btn btn-secondary btn-sm">
                My savings
              </Link>
              <button
                className="btn btn-ghost btn-sm px-3"
                aria-label="Log out"
                title="Log out"
                onClick={() => {
                  signOut();
                  router.push("/");
                }}
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link href="/login" className="btn btn-ghost btn-sm hidden sm:inline-flex">
                Log in
              </Link>
              <Link href="/register" className="btn btn-primary btn-sm">
                Start saving
              </Link>
            </div>
          ))}
      </div>
    </header>
  );
}

/** Wraps pages that need a logged-in member. */
export function MembersOnly({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user) {
      router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    }
  }, [loading, user, router]);
  if (loading || !user) {
    return <div className="container-x py-24 text-center text-muted">Loading…</div>;
  }
  return <>{children}</>;
}
