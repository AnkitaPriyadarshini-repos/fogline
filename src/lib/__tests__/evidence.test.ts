import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_SNS_HOURLY_CAP } from "../dedupe-lock";
import {
  CLOUDWATCH_ALARM_SPECS,
  EXPECTED_EVIDENCE_SCREENSHOTS,
  WELL_ARCHITECTED_ROWS,
} from "../evidence-data";
import {
  STALENESS_METRIC_DIMENSION_NAME,
  STALENESS_METRIC_DIMENSION_VALUE,
  STALENESS_METRIC_NAME,
  STALENESS_METRIC_NAMESPACE,
} from "../staleness-metric";

describe("evidence-pack: sanitized architecture, constants, and read-only guarantees", () => {
  it("reads CloudWatch alarm metrics and caps from shared single-source constants", () => {
    const staleAlarm = CLOUDWATCH_ALARM_SPECS.find(
      (a) => a.alarmName === "fogline-stale-evaluations"
    );
    expect(staleAlarm).toBeDefined();
    expect(staleAlarm?.metric).toContain(STALENESS_METRIC_NAMESPACE);
    expect(staleAlarm?.metric).toContain(STALENESS_METRIC_NAME);
    expect(staleAlarm?.metric).toContain(
      `${STALENESS_METRIC_DIMENSION_NAME}=${STALENESS_METRIC_DIMENSION_VALUE}`
    );
    expect(staleAlarm?.threshold).toBe("> 600 seconds");
    expect(staleAlarm?.treatMissingData).toBe("BREACHING");

    expect(WELL_ARCHITECTED_ROWS.length).toBe(6);
    expect(
      WELL_ARCHITECTED_ROWS.some((r) =>
        r.implementedControl.includes(`${DEFAULT_SNS_HOURLY_CAP}/hr`)
      )
    ).toBe(true);
    expect(EXPECTED_EVIDENCE_SCREENSHOTS.map((s) => s.filename)).toEqual([
      "alert-email-and-dashboard.png",
      "alarm-dlq-firing.png",
      "alarm-stale-firing.png",
      "verify-live-pass.png",
    ]);
  });

  it("keeps architecture SVG synced between docs/images/architecture.svg and public/evidence/architecture.svg", () => {
    const docsSvg = fs.readFileSync(
      path.resolve(process.cwd(), "docs/images/architecture.svg"),
      "utf8"
    );
    const publicSvg = fs.readFileSync(
      path.resolve(process.cwd(), "public/evidence/architecture.svg"),
      "utf8"
    );
    expect(docsSvg).toBe(publicSvg);
    expect(docsSvg).toContain("Open-Meteo");
    expect(docsSvg).toContain("fogline-evaluator-dlq");
    expect(docsSvg).toContain("fogline-ops-alerts");
  });

  it("ensures /evidence page and EvidenceView stay strictly read-only with zero fetches or mutations", () => {
    const pageSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/evidence/page.tsx"),
      "utf8"
    );
    const viewSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/EvidenceView.tsx"),
      "utf8"
    );
    const combined = `${pageSrc}\n${viewSrc}`;
    expect(combined).not.toMatch(/\bfetch\s*\(/);
    expect(combined).not.toMatch(/\b(POST|PUT|DELETE|PATCH)\b/);
    expect(combined).not.toContain("mintUiActionToken");
  });
});
