import { describe, expect, it } from "vitest";
import { buildFallbackIcs, buildWhatsAppShareUrl } from "../ics-export";
import type { SelectedFallback } from "../types";

const SAMPLE_FALLBACK: SelectedFallback = {
  trainNumber: "15909",
  trainName: "Avadh Assam Express",
  fromCode: "MB",
  toCode: "DEC",
  scheduledDep: "2026-12-19T05:35:00+05:30",
  scheduledArr: "2026-12-19T11:20:00+05:30",
  platform: "PF-01",
  seatClassSummary: "2A / 3A / SL Available",
  arrivalAfterTransferMin: 65,
  connectionMarginMin: 47,
};

describe("ics-export: RFC-5545 calendar & WhatsApp deep link helpers", () => {
  it("generates valid RFC-5545 calendar content with UTC timestamps and margin notes", () => {
    const ics = buildFallbackIcs({
      corridorLabel: "LKO → MB → DEC",
      leg1TrainNumber: "12229",
      currentDelayMin: 65,
      stationTransferMin: 18,
      fallback: SAMPLE_FALLBACK,
    });

    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("BEGIN:VEVENT");
    // 05:35 +05:30 = 00:05Z; 11:20 +05:30 = 05:50Z
    expect(ics).toContain("DTSTART:20261219T000500Z");
    expect(ics).toContain("DTEND:20261219T055000Z");
    expect(ics).toContain(
      "SUMMARY:Fogline Fallback: 15909 Avadh Assam Express (MB -> DEC)"
    );
    expect(ics).toContain("LOCATION:MB (PF-01)");
    expect(ics).toContain("Safe Margin: +47m");
    expect(ics).toContain("END:VEVENT");
    expect(ics).toContain("END:VCALENDAR");
  });

  it("builds properly encoded wa.me deep links", () => {
    const url = buildWhatsAppShareUrl(
      "Fogline Alert: 12229 +65m at MB — switch to 15909"
    );
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(url.replace("https://wa.me/?text=", ""))).toBe(
      "Fogline Alert: 12229 +65m at MB — switch to 15909"
    );
  });
});
