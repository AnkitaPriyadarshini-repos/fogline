import { describe, expect, it } from "vitest";
import { parsePnrSmsText, SAMPLE_IRCTC_PNR_SMS } from "../pnr-parser";

describe("pnr-parser: IRCTC SMS heuristic extraction", () => {
  it("parses multi-leg sample IRCTC PNR SMS into CreateTripInput", () => {
    const result = parsePnrSmsText(SAMPLE_IRCTC_PNR_SMS);
    expect(result.summary.pnr).toBe("2419857310");
    expect(result.summary.detectedTrains).toEqual(["12393", "12003"]);
    expect(result.parsed.fromCode).toBe("PNBE");
    expect(result.parsed.transferCode).toBe("CNB");
    expect(result.parsed.toCode).toBe("NDLS");
    expect(result.parsed.stationTransferMin).toBe(20);
    expect(result.parsed.alertEmail).toBe("sandbox-passenger@example.invalid");
  });

  it("throws descriptive error when no 5-digit train number is present", () => {
    expect(() => parsePnrSmsText("PNR 1234567890 confirmed")).toThrow(
      /5-digit/
    );
  });
});
