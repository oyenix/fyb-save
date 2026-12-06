// File: frontend/app/not-found.tsx
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="container-x flex flex-1 flex-col items-center justify-center py-24 text-center">
        <p className="num text-[120px] font-bold leading-none foil md:text-[160px]">404</p>
        <h2 className="h2 mt-4">This page went missing</h2>
        <p className="mt-3 max-w-md text-muted">The link may be broken, or the goal or pot no longer exists.</p>
        <Link href="/" className="btn btn-primary mt-8">
          Go home
        </Link>
      </main>
    </div>
  );
}
