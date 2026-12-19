import { beforeEach, describe, expect, it } from "vitest";
import {
  clearFogWeatherCache,
  fetchJunctionFogWeather,
  parseOpenMeteoCurrentPayload,
} from "../fog-weather";

describe("fog-weather: Open-Meteo parsing & graceful fallback", () => {
  beforeEach(() => {
    clearFogWeatherCache();
  });

  it("parses valid Open-Meteo current visibility, humidity, and WMO code", () => {
    const parsed = parseOpenMeteoCurrentPayload("MB", {
      current: {
        time: "2026-12-19T06:00",
        visibility: 85.4,
        relative_humidity_2m: 96.2,
        weather_code: 45,
      },
    });

    expect(parsed).not.toBeNull();
    expect(parsed?.source).toBe("OPEN_METEO");
    expect(parsed?.stationCode).toBe("MB");
    expect(parsed?.visibilityMeters).toBe(85);
    expect(parsed?.relativeHumidityPct).toBe(96);
    expect(parsed?.weatherSummary).toBe("Fog / Freezing Fog");
  });

  it("returns null for malformed Open-Meteo payloads missing numeric visibility", () => {
    expect(parseOpenMeteoCurrentPayload("CNB", null)).toBeNull();
    expect(parseOpenMeteoCurrentPayload("CNB", { current: {} })).toBeNull();
    expect(
      parseOpenMeteoCurrentPayload("CNB", { current: { visibility: "fog" } })
    ).toBeNull();
  });

  it("caches Open-Meteo readings for 5 minutes to avoid redundant network calls", async () => {
    let calls = 0;
    const mockFetch: typeof fetch = async () => {
      calls += 1;
      return new Response(
        JSON.stringify({
          current: {
            time: "2026-12-19T06:15",
            visibility: 140,
            relative_humidity_2m: 91,
            weather_code: 45,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const first = await fetchJunctionFogWeather("CNB", mockFetch);
    const second = await fetchJunctionFogWeather("CNB", mockFetch);

    expect(first.source).toBe("OPEN_METEO");
    expect(first.visibilityMeters).toBe(140);
    expect(second.visibilityMeters).toBe(140);
    expect(calls).toBe(1);
  });

  it("falls back gracefully to simulated weather if Open-Meteo errors or times out", async () => {
    const failingFetch: typeof fetch = async () => {
      throw new Error("Simulated 3s timeout");
    };

    const fallback = await fetchJunctionFogWeather("HWH", failingFetch);
    expect(fallback.source).toBe("SIMULATED_FALLBACK");
    expect(fallback.stationCode).toBe("HWH");
    expect(fallback.visibilityMeters).toBe(160);
    expect(fallback.relativeHumidityPct).toBe(86);
  });
});
