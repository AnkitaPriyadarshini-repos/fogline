"use client";

import Link from "next/link";

export default function GlobalSegmentError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#F4F6F9] text-[#0F172A]">
      <header className="border-b border-white/10 bg-[#0B1220] text-white">
        <div className="mx-auto flex h-14 max-w-4xl items-center px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-bold">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/20 bg-white/10 font-mono text-xs">
              FL
            </span>
            <span>FOGLINE</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#DC2626]">
          Temporary Console Issue
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#0F172A]">
          Unable to load the corridor view right now
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Please retry loading the page. If live triggers are busy or capped,
          you can still test the math on our read-only replay page.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-lg bg-[#0B1220] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Retry
          </button>
          <Link
            href="/judge"
            className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
          >
            Open Judge Replay (/judge)
          </Link>
        </div>
      </main>

      <footer className="border-t border-[#E2E8F0] bg-white/80 py-4">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 font-mono text-[11px] text-slate-600">
          <span>Weather visibility data by Open-Meteo.com (CC BY 4.0)</span>
          <span>Timetables approximate</span>
        </div>
      </footer>
    </div>
  );
}
