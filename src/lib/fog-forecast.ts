export interface FogForecastInput {
  transferCode: string;
  fogCorridorLevel: "LOW" | "MODERATE" | "SEVERE";
  fogSeverityMultiplier: number;
  currentDelayMin: number;
  netMarginMin: number;
  visibilityMeters?: number;
}

export interface FogForecastResult {
  visibilityMeters: number;
  visibilityBand: "DENSE_FOG" | "MODERATE_FOG" | "LIGHT_MIST";
  visibilityLabel: string;
  corridorVolatility: number;
  projectedDelayAt30m: number;
  projectedDelayAt60m: number;
  projectedDelayAt90m: number;
  addedDelay30m: number;
  addedDelay60m: number;
  addedDelay90m: number;
  riskEscalationWindow:
    | "ALREADY_MISS_LIKELY"
    | "< 30m"
    | "30m – 60m"
    | "60m – 90m"
    | "> 90m (Stable)";
}

const STATION_DECEMBER_VOLATILITY: Record<string, number> = {
  MB: 1.3,
  CNB: 1.25,
  LKO: 1.25,
  NDLS: 1.25,
  DLI: 1.25,
  PNBE: 1.2,
  HWH: 1.12,
};

export function defaultVisibilityForCorridor(
  transferCode: string,
  fogCorridorLevel: "LOW" | "MODERATE" | "SEVERE"
): number {
  const code = transferCode.trim().toUpperCase();
  if (code === "MB" || code === "CNB" || fogCorridorLevel === "SEVERE") {
    return 50;
  }
  if (code === "HWH" || fogCorridorLevel === "MODERATE") {
    return 150;
  }
  return 400;
}

export function classifyVisibilityBand(visibilityMeters: number): {
  band: FogForecastResult["visibilityBand"];
  label: string;
  slipRatePer30m: number;
} {
  if (visibilityMeters <= 75) {
    return {
      band: "DENSE_FOG",
      label: "Dense Fog (≤75m)",
      slipRatePer30m: 14,
    };
  }
  if (visibilityMeters <= 220) {
    return {
      band: "MODERATE_FOG",
      label: "Moderate Fog (≤220m)",
      slipRatePer30m: 7,
    };
  }
  return {
    band: "LIGHT_MIST",
    label: "Light Mist (>220m)",
    slipRatePer30m: 2,
  };
}

/**
 * Deterministic Fog-Persistence Forecaster:
 * Layers IMD visibility readings (50m dense / 150m moderate / 400m light)
 * over each corridor's Dec-Jan historical volatility multiplier to project
 * delay accumulation at +30m, +60m, and +90m.
 */
export function forecastCorridorFog(
  input: FogForecastInput
): FogForecastResult {
  const code = input.transferCode.trim().toUpperCase();
  const visibilityMeters = Math.max(
    10,
    Math.round(
      input.visibilityMeters ??
        defaultVisibilityForCorridor(code, input.fogCorridorLevel)
    )
  );
  const corridorVolatility =
    STATION_DECEMBER_VOLATILITY[code] ?? input.fogSeverityMultiplier;

  const { band, label, slipRatePer30m } =
    classifyVisibilityBand(visibilityMeters);

  // Compounding factor slightly increases over 60m and 90m when visibility stays dense
  const stepUnit = slipRatePer30m * corridorVolatility;
  const addedDelay30m = Math.round(stepUnit);
  const addedDelay60m = Math.round(stepUnit * 2.1);
  const addedDelay90m = Math.round(stepUnit * 3.25);

  const projectedDelayAt30m = input.currentDelayMin + addedDelay30m;
  const projectedDelayAt60m = input.currentDelayMin + addedDelay60m;
  const projectedDelayAt90m = input.currentDelayMin + addedDelay90m;

  let riskEscalationWindow: FogForecastResult["riskEscalationWindow"];
  if (input.netMarginMin < 0) {
    riskEscalationWindow = "ALREADY_MISS_LIKELY";
  } else if (input.netMarginMin - addedDelay30m < 0) {
    riskEscalationWindow = "< 30m";
  } else if (input.netMarginMin - addedDelay60m < 0) {
    riskEscalationWindow = "30m – 60m";
  } else if (input.netMarginMin - addedDelay90m < 0) {
    riskEscalationWindow = "60m – 90m";
  } else {
    riskEscalationWindow = "> 90m (Stable)";
  }

  return {
    visibilityMeters,
    visibilityBand: band,
    visibilityLabel: label,
    corridorVolatility,
    projectedDelayAt30m,
    projectedDelayAt60m,
    projectedDelayAt90m,
    addedDelay30m,
    addedDelay60m,
    addedDelay90m,
    riskEscalationWindow,
  };
}
