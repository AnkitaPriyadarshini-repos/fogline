import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import {
  EvidenceView,
  type EvidenceTestSummary,
  type ExistingScreenshot,
} from "@/components/EvidenceView";
import { EXPECTED_EVIDENCE_SCREENSHOTS } from "@/lib/evidence-data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Evidence Pack · FOGLINE",
  description:
    "Static sanitized AWS Well-Architected evidence, CloudWatch alarm thresholds, architecture diagram, and Vitest test coverage for Fogline.",
};

function loadTestSummary(): EvidenceTestSummary | null {
  const filePath = path.join(process.cwd(), "src", "lib", "evidence-tests.json");
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as EvidenceTestSummary;
  } catch {
    return null;
  }
}

function loadAvailableScreenshots(): ExistingScreenshot[] {
  const evidenceDir = path.join(process.cwd(), "public", "evidence");
  return EXPECTED_EVIDENCE_SCREENSHOTS.filter((shot) =>
    fs.existsSync(path.join(evidenceDir, shot.filename))
  ).map((shot) => ({
    filename: shot.filename,
    title: shot.title,
    caption: shot.caption,
  }));
}

export default function EvidencePage() {
  const testSummary = loadTestSummary();
  const availableScreenshots = loadAvailableScreenshots();
  return (
    <EvidenceView
      testSummary={testSummary}
      availableScreenshots={availableScreenshots}
    />
  );
}
