"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Cpu,
  Database,
  Globe,
  Radio,
  RefreshCw,
  X,
} from "lucide-react";
import { useEffect } from "react";
import type { BackendMode, ServiceHealthFlags } from "@/lib/types";

interface AwsArchitectureModalProps {
  open: boolean;
  mode: BackendMode;
  region: string;
  serviceHealth?: ServiceHealthFlags;
  isPolling: boolean;
  onPollAll: () => void;
  onClose: () => void;
}

interface NodeCardProps {
  title: string;
  service: string;
  resourceName: string;
  healthy: boolean;
  icon: React.ReactNode;
  badgeText: string;
}

function ArchitectureNode({
  title,
  service,
  resourceName,
  healthy,
  icon,
  badgeText,
}: NodeCardProps) {
  return (
    <div
      className={`rounded-xl border p-3.5 transition-colors ${
        healthy
          ? "border-emerald-200 bg-white shadow-sm"
          : "border-amber-200 bg-amber-50/40"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200 bg-[#FFFBEB] text-[#B45309]">
            {icon}
          </span>
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600">
              {service}
            </div>
            <div className="text-xs font-bold text-[#0F172A]">{title}</div>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
            healthy
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-amber-200 bg-amber-50 text-amber-700"
          }`}
        >
          <CheckCircle2 className="h-3 w-3" />
          {badgeText}
        </span>
      </div>

      <div className="mt-2.5 truncate rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-700" title={resourceName}>
        {resourceName}
      </div>
    </div>
  );
}

export function AwsArchitectureModal({
  open,
  mode,
  region,
  serviceHealth,
  isPolling,
  onPollAll,
  onClose,
}: AwsArchitectureModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const isAwsLive = mode === "AWS LIVE";
  const hasDdb = Boolean(serviceHealth?.storage && isAwsLive);
  const hasLambda = Boolean(serviceHealth?.evaluator && isAwsLive);
  const hasSns = Boolean(serviceHealth?.alerts && isAwsLive);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1220]/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Live AWS Event-Driven Architecture"
        >
          <div className="fixed inset-0" onClick={onClose} />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] shadow-2xl"
          >
            {/* Midnight Rail Modal Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0B1220] px-5 py-4 text-white">
              <div>
                <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-slate-300">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                  <span>LIVE EVENT-DRIVEN PIPELINE · REGION {region}</span>
                </div>
                <h2 className="mt-0.5 text-base font-bold text-white">
                  AWS Amplify Gen 2 Serverless Architecture
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isPolling}
                  onClick={onPollAll}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 font-mono text-xs font-medium text-white hover:bg-white/20 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 text-[#F59E0B] ${
                      isPolling ? "animate-spin" : ""
                    }`}
                  />
                  {isPolling ? "Polling..." : "Trigger Live Scan"}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-white/15 bg-white/10 p-1.5 text-slate-200 hover:bg-white/20 hover:text-white"
                  aria-label="Close architecture modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-5 p-5">
              {/* Visual Pipeline Diagram */}
              <div className="grid grid-cols-1 items-center gap-3 lg:grid-cols-11">
                <div className="lg:col-span-3">
                  <ArchitectureNode
                    service="AWS Amplify SSR"
                    title="Next.js 15 Console"
                    resourceName={`WEB_COMPUTE · ${mode}`}
                    healthy={isAwsLive}
                    badgeText={isAwsLive ? "AWS LIVE" : "FALLBACK"}
                    icon={<Globe className="h-4 w-4" />}
                  />
                </div>

                <div className="hidden items-center justify-center text-slate-400 lg:col-span-1 lg:flex">
                  <div className="flex flex-col items-center font-mono text-[10px] text-slate-600">
                    <span>R/W</span>
                    <div className="flex items-center">
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <ArrowRight className="h-3.5 w-3.5" />
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-3">
                  <ArchitectureNode
                    service="Amazon DynamoDB"
                    title="FoglineTrips Table"
                    resourceName="FoglineTrips (PAY_PER_REQUEST)"
                    healthy={hasDdb}
                    badgeText={hasDdb ? "VERIFIED" : "UNWIRED"}
                    icon={<Database className="h-4 w-4" />}
                  />
                </div>

                <div className="hidden items-center justify-center text-slate-400 lg:col-span-1 lg:flex">
                  <div className="flex flex-col items-center font-mono text-[10px] text-slate-600">
                    <span>EVAL</span>
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </div>
                </div>

                <div className="lg:col-span-3">
                  <ArchitectureNode
                    service="AWS Lambda"
                    title="risk-evaluator"
                    resourceName="risk-evaluator"
                    healthy={hasLambda}
                    badgeText={hasLambda ? "VERIFIED" : "UNWIRED"}
                    icon={<Cpu className="h-4 w-4" />}
                  />
                </div>
              </div>

              {/* Lower Row: EventBridge -> Lambda -> SNS */}
              <div className="grid grid-cols-1 items-center gap-3 lg:grid-cols-11">
                <div className="lg:col-span-5">
                  <ArchitectureNode
                    service="Amazon EventBridge"
                    title="5-Minute Fog Poll Rule"
                    resourceName="fogline-5min-fog-poll · rate(5 minutes)"
                    healthy={isAwsLive}
                    badgeText={isAwsLive ? "ENABLED" : "STANDBY"}
                    icon={<Radio className="h-4 w-4" />}
                  />
                </div>

                <div className="hidden items-center justify-center text-slate-500 lg:col-span-1 lg:flex">
                  <ArrowRight className="h-4 w-4" />
                </div>

                <div className="lg:col-span-5">
                  <ArchitectureNode
                    service="Amazon SNS"
                    title="fogline-alerts Topic"
                    resourceName="fogline-alerts"
                    healthy={hasSns}
                    badgeText={hasSns ? "ARMED" : "UNWIRED"}
                    icon={<BellRing className="h-4 w-4" />}
                  />
                </div>
              </div>

              {/* Safe Pipeline Health Indicators */}
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 font-mono text-xs">
                <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Sanitized Pipeline Health (`GET /api/health`)
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <div className="text-[10px] text-slate-600">Persistence</div>
                    <div className="mt-0.5 font-bold text-[#0F172A]">
                      {hasDdb ? "OK (DynamoDB)" : "Fallback"}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <div className="text-[10px] text-slate-600">Evaluator</div>
                    <div className="mt-0.5 font-bold text-[#0F172A]">
                      {hasLambda ? "OK (Lambda)" : "Fallback"}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <div className="text-[10px] text-slate-600">Alerts</div>
                    <div className="mt-0.5 font-bold text-[#0F172A]">
                      {hasSns ? "OK (SNS)" : "Simulated"}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <div className="text-[10px] text-slate-600">Scheduler</div>
                    <div className="mt-0.5 font-bold text-[#0F172A]">
                      {serviceHealth?.scheduler ? "OK (5m Rule)" : "Manual"}
                    </div>
                  </div>
                </div>
              </div>

              {/* Honest Data Boundary + Region & India DLT Compliance */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-xs">
                  <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#0F172A]">
                    Honest Data &amp; Region Architecture
                  </div>
                  <p className="mt-1.5 leading-relaxed text-slate-700">
                    <strong>Backend:</strong> Live AWS (Amplify SSR, DynamoDB{" "}
                    <code className="font-mono text-[11px]">FoglineTrips</code>{" "}
                    with conditional dedupe locks, EventBridge 5m rule, Lambda{" "}
                    <code className="font-mono text-[11px]">risk-evaluator</code>,
                    and Amazon SNS).{" "}
                    <strong>Fog Feed:</strong> Live Open-Meteo visibility/RH (5m
                    cache, simulated fallback).{" "}
                    <strong>Train Status:</strong> Simulated telemetry &amp;{" "}
                    <code className="font-mono text-[11px]">POST /api/webhook</code>{" "}
                    (HMAC-SHA256 ready).
                  </p>
                  <p className="mt-2 leading-relaxed text-slate-600">
                    <strong>Why {region} vs. ap-south-1:</strong> Sandbox deployed
                    in <code className="font-mono text-[11px]">{region}</code>{" "}
                    (Sydney); production Indian rollout targets{" "}
                    <code className="font-mono text-[11px]">ap-south-1</code>{" "}
                    (Mumbai) for Indian data residency and regional proximity,
                    using Email / Push / WhatsApp where commercial Indian SMS
                    requires <strong>TRAI DLT</strong> registration.
                  </p>
                </div>

                <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-xs">
                  <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#0F172A]">
                    Forecast Methodology (Deterministic Heuristic)
                  </div>
                  <p className="mt-1.5 leading-relaxed text-slate-700">
                    The <code className="font-mono text-[11px]">+30m / +60m / +90m</code>{" "}
                    fog escalation strip in{" "}
                    <code className="font-mono text-[11px]">fog-forecast.ts</code>{" "}
                    uses an explicit, auditable heuristic rather than a black-box
                    model:
                  </p>
                  <ul className="mt-1.5 space-y-1 font-mono text-[11px] text-slate-700">
                    <li>
                      • IMD visibility slip rate: ≤75m (14m/30m), ≤220m (7m/30m),
                      &gt;220m (2m/30m)
                    </li>
                    <li>
                      • Corridor volatility (assumed heuristic constants, to be
                      calibrated against historical delay data): MB 1.30×,
                      CNB/LKO/NDLS 1.25×, HWH 1.12×
                    </li>
                    <li>
                      • Escalation factors: 1.0× (+30m), 2.1× (+60m), 3.25×
                      (+90m)
                    </li>
                  </ul>
                </div>
              </div>

              {/* Well-Architected Production Roadmap */}
              <div className="rounded-xl border border-[#C7D2FE] bg-[#EEF2FF]/50 p-4 text-xs">
                <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#1E1B4B]">
                  Well-Architected Production Roadmap
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#C7D2FE] bg-white p-2.5 text-slate-700">
                    <strong className="text-[#0F172A]">
                      Mumbai Residency &amp; DynamoDB Scale:
                    </strong>{" "}
                    Migrate to{" "}
                    <code className="font-mono text-[11px]">ap-south-1</code>{" "}
                    with Cognito auth, DynamoDB TTL on{" "}
                    <code className="font-mono text-[11px]">expiresAt</code>, and
                    GSI/Query partitioning instead of table scans.
                  </div>
                  <div className="rounded-lg border border-[#C7D2FE] bg-white p-2.5 text-slate-700">
                    <strong className="text-[#0F172A]">
                      Webhook Edge Throttling:
                    </strong>{" "}
                    HMAC-SHA256 verification (
                    <code className="font-mono text-[11px]">
                      X-Fogline-Signature
                    </code>
                    ) is built in; add API Gateway WAF / per-client rate quotas
                    at the edge.
                  </div>
                  <div className="rounded-lg border border-[#C7D2FE] bg-white p-2.5 text-slate-700">
                    <strong className="text-[#0F172A]">
                      SQS DLQ &amp; Conditional Locks (Deployed):
                    </strong>{" "}
                    EventBridge failed targets route to{" "}
                    <code className="font-mono text-[11px]">
                      fogline-evaluator-dlq
                    </code>{" "}
                    (2 retries, 14d retention) alongside conditional DynamoDB
                    dedupe locks &amp; scoped IAM.
                  </div>
                  <div className="rounded-lg border border-[#C7D2FE] bg-white p-2.5 text-slate-700">
                    <strong className="text-[#0F172A]">
                      CloudWatch Stale Alarms (Deployed) &amp; Cost:
                    </strong>{" "}
                    <code className="font-mono text-[11px]">
                      fogline-stale-evaluations
                    </code>{" "}
                    (15m missing invocations) &amp;{" "}
                    <code className="font-mono text-[11px]">
                      fogline-evaluator-dlq-depth
                    </code>{" "}
                    route to dedicated{" "}
                    <code className="font-mono text-[11px]">
                      fogline-ops-alerts
                    </code>{" "}
                    (separate from passenger{" "}
                    <code className="font-mono text-[11px]">
                      fogline-alerts
                    </code>
                    ); <strong>approx. $0.85–$1.50 / mo</strong> per 1,000
                    trips.
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
