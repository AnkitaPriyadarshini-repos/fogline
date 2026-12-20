import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  FileCheck2,
  Scale,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import {
  CLOUDWATCH_ALARM_SPECS,
  EXPECTED_EVIDENCE_SCREENSHOTS,
  WELL_ARCHITECTED_ROWS,
} from "@/lib/evidence-data";

export interface ExistingScreenshot {
  filename: string;
  title: string;
  caption: string;
}

export interface EvidenceTestSummary {
  generatedAt: string;
  source: string;
  totalSuites: number;
  totalTests: number;
  passedTests: number;
  suites: Array<{
    file: string;
    passed: number;
    total: number;
  }>;
}

interface EvidenceViewProps {
  testSummary: EvidenceTestSummary | null;
  availableScreenshots: ExistingScreenshot[];
}

export function EvidenceView({
  testSummary,
  availableScreenshots,
}: EvidenceViewProps) {
  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F4F6F9] text-[#0F172A]">
      {/* Header Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0B1220]/95 text-white backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="flex items-center gap-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/10 font-mono text-xs font-bold tracking-wider">
                FL
              </span>
              <span className="text-sm font-bold tracking-[-0.02em] sm:text-base">
                FOGLINE
              </span>
            </Link>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-200">
              READ-ONLY EVIDENCE PACK
            </span>
          </div>

          <nav
            aria-label="Evidence navigation"
            className="flex shrink-0 items-center gap-2"
          >
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Dashboard</span>
            </Link>
            <Link
              href="/judge"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <Scale className="h-3.5 w-3.5" />
              <span>Judge Replay</span>
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        {/* Intro */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#059669]">
            Sanitized Architecture &amp; Verification Artifacts
          </p>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-[#0F172A] sm:text-2xl">
            AWS Event-Driven Evidence Pack
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Static overview of Fogline&apos;s AWS Amplify Gen 2 infrastructure,
            CloudWatch alarms, Well-Architected controls, and Vitest test coverage.
            Zero secrets, AWS account identifiers, ARNs, or recipient emails are
            exposed on this page.
          </p>
        </section>

        {/* Architecture SVG */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[#0F172A]">
              1. AWS Serverless Event Flow
            </h2>
            <span className="font-mono text-[11px] text-slate-500">
              Region: ap-southeast-2 (Amplify Gen 2)
            </span>
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-[#0B1220]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/evidence/architecture.svg"
              alt="Fogline AWS event-driven architecture showing Open-Meteo input, signed webhook, EventBridge 5m cron, risk-evaluator Lambda, SQS DLQ, DynamoDB FoglineTrips, 10/hr cap and conditional lock guard, CloudWatch alarms, and isolated SNS passenger vs ops topics."
              className="h-auto w-full"
            />
          </div>
        </section>

        {/* Well-Architected Mapping */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#4F46E5]" />
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[#0F172A]">
              2. AWS Well-Architected Framework Mapping
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-mono text-[11px] uppercase text-slate-600">
                  <th className="py-2 pr-4">Pillar</th>
                  <th className="py-2 pr-4">Implemented Control in Repo</th>
                  <th className="py-2">Source Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {WELL_ARCHITECTED_ROWS.map((row) => (
                  <tr key={row.pillar}>
                    <td className="py-2.5 pr-4 align-top font-semibold text-[#0F172A]">
                      {row.pillar}
                    </td>
                    <td className="py-2.5 pr-4 align-top text-slate-700">
                      {row.implementedControl}
                    </td>
                    <td className="py-2.5 align-top font-mono text-[11px] text-slate-600">
                      {row.repoArtifact}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* CloudWatch Alarms */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#D97706]" />
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[#0F172A]">
              3. CloudWatch Alarms &amp; Single-Source Thresholds
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-mono text-[11px] uppercase text-slate-600">
                  <th className="py-2 pr-4">Alarm Name</th>
                  <th className="py-2 pr-4">Metric &amp; Namespace</th>
                  <th className="py-2 pr-4">Threshold</th>
                  <th className="py-2 pr-4">Periods</th>
                  <th className="py-2 pr-4">Missing Data</th>
                  <th className="py-2">SNS Topic</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {CLOUDWATCH_ALARM_SPECS.map((alarm) => (
                  <tr key={alarm.alarmName}>
                    <td className="py-2.5 pr-4 font-mono font-semibold text-[#0F172A]">
                      {alarm.alarmName}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-700">
                      {alarm.metric}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[#DC2626]">
                      {alarm.threshold}
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums">
                      {alarm.evaluationPeriods}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[11px]">
                      {alarm.treatMissingData}
                    </td>
                    <td className="py-2.5 font-mono text-[11px] text-[#059669]">
                      {alarm.targetTopic}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Build-Time Vitest Evidence */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-[#059669]" />
              <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                4. Automated Test Coverage Summary
              </h2>
            </div>

            {testSummary && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-0.5 font-mono text-xs font-bold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {testSummary.passedTests} / {testSummary.totalTests} passing across{" "}
                {testSummary.totalSuites} suites
              </span>
            )}
          </div>

          {testSummary ? (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {testSummary.suites.map((suite) => (
                <div
                  key={suite.file}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs"
                >
                  <span className="truncate pr-2 text-slate-700" title={suite.file}>
                    {suite.file}
                  </span>
                  <span className="shrink-0 font-bold tabular-nums text-[#059669]">
                    {suite.passed}/{suite.total}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-600">
              Test evidence summary unavailable during this build; run{" "}
              <code>node scripts/gen-evidence.mjs --vitest</code> locally.
            </p>
          )}
        </section>

        {/* Optional Screenshots (Rendered ONLY if present on disk) */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[#0F172A]">
            5. Captured Runtime Screenshots
          </h2>

          {availableScreenshots.length > 0 ? (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {availableScreenshots.map((shot) => (
                <figure
                  key={shot.filename}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/evidence/${shot.filename}`}
                    alt={shot.title}
                    className="h-auto w-full border-b border-slate-200 object-cover"
                  />
                  <figcaption className="p-3">
                    <div className="font-mono text-xs font-bold text-[#0F172A]">
                      {shot.title}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{shot.caption}</p>
                  </figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              <p className="font-medium text-slate-700">
                No runtime screenshot PNGs committed under{" "}
                <code className="font-mono">public/evidence/</code> yet.
              </p>
              <p className="mt-1">
                Captured screenshots appear here automatically once saved to{" "}
                <code className="font-mono">public/evidence/</code> using:{" "}
                {EXPECTED_EVIDENCE_SCREENSHOTS.map((s) => s.filename).join(", ")}.
              </p>
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-[#E2E8F0] bg-white/80 py-4">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 font-mono text-[11px] text-slate-600 sm:px-6">
          <span>
            Weather visibility data by{" "}
            <a
              href="https://open-meteo.com/"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-[#0F172A]"
            >
              Open-Meteo.com
            </a>{" "}
            (CC BY 4.0)
          </span>
          <span>
            Timetables approximate — replayable scenario controls over AWS backend.
          </span>
        </div>
      </footer>
    </div>
  );
}
