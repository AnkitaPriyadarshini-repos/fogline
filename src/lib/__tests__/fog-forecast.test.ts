import { describe, expect, it } from "vitest";
import {
  classifyVisibilityBand,
  defaultVisibilityForCorridor,
  forecastCorridorFog,
} from "../fog-forecast";

describe("fog-forecast: IMD visibility & corridor volatility forecasting", () => {
  it("assigns realistic default IMD visibility by junction and fog level", () => {
    expect(defaultVisibilityForCorridor("MB", "SEVERE")).toBe(50);
    expect(defaultVisibilityForCorridor("CNB", "SEVERE")).toBe(50);
    expect(defaultVisibilityForCorridor("HWH", "MODERATE")).toBe(150);
    expect(defaultVisibilityForCorridor("BBS", "LOW")).toBe(400);
  });

  it("classifies dense, moderate, and light visibility bands cleanly", () => {
    expect(classifyVisibilityBand(50).band).toBe("DENSE_FOG");
    expect(classifyVisibilityBand(150).band).toBe("MODERATE_FOG");
    expect(classifyVisibilityBand(400).band).toBe("LIGHT_MIST");
  });

  it("projects monotonically increasing delays at +30m, +60m, and +90m", () => {
    const denseCnb = forecastCorridorFog({
      transferCode: "CNB",
      fogCorridorLevel: "SEVERE",
      fogSeverityMultiplier: 1.25,
      currentDelayMin: 45,
      netMarginMin: 15,
      visibilityMeters: 50,
    });

    expect(denseCnb.addedDelay30m).toBeGreaterThan(0);
    expect(denseCnb.projectedDelayAt30m).toBeLessThan(
      denseCnb.projectedDelayAt60m
    );
    expect(denseCnb.projectedDelayAt60m).toBeLessThan(
      denseCnb.projectedDelayAt90m
    );
    // netMarginMin=15, addedDelay30m=round(14*1.25)=18 -> crosses <0 within < 30m
    expect(denseCnb.riskEscalationWindow).toBe("< 30m");
  });

  it("returns ALREADY_MISS_LIKELY when netMarginMin is already negative", () => {
    const mb = forecastCorridorFog({
      transferCode: "MB",
      fogCorridorLevel: "SEVERE",
      fogSeverityMultiplier: 1.25,
      currentDelayMin: 65,
      netMarginMin: -43,
    });
    expect(mb.riskEscalationWindow).toBe("ALREADY_MISS_LIKELY");
  });

  it("returns > 90m (Stable) for clear visibility and healthy margin", () => {
    const clear = forecastCorridorFog({
      transferCode: "BBS",
      fogCorridorLevel: "LOW",
      fogSeverityMultiplier: 1.0,
      currentDelayMin: 0,
      netMarginMin: 45,
      visibilityMeters: 450,
    });
    expect(clear.visibilityBand).toBe("LIGHT_MIST");
    expect(clear.riskEscalationWindow).toBe("> 90m (Stable)");
  });
});
