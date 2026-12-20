import { describe, expect, it } from "vitest";
import { clearFogWeatherCache, fetchJunctionFogWeather } from "../fog-weather";
import { createSeedState } from "../sample-routes";
import { buildTripCardViewModel } from "../trip-view-model";

describe("trip-view-model: live-now vs scenario-time card labels", () => {
  it("produces both a Live now weather label and a Scenario fog event time label for every seeded corridor", () => {
    const refNow = new Date("2026-12-19T14:00:00.000Z"); // 19:30 IST
    const { trips } = createSeedState(refNow);

    for (const trip of trips) {
      const vmWithLiveWeather = buildTripCardViewModel(
        {
          ...trip,
          liveWeather: {
            stationCode: trip.leg1.toCode,
            stationName: trip.leg1.toName,
            source: "OPEN_METEO",
            visibilityMeters: 8500,
            relativeHumidityPct: 48,
            weatherCode: 0,
            weatherSummary: "Clear sky",
            observedAt: refNow.toISOString(),
          },
        },
        refNow.getTime()
      );

      expect(vmWithLiveWeather.liveNowLabel).toContain("Live now");
      expect(vmWithLiveWeather.liveNowLabel).toContain("8.5 km · Clear");
      expect(vmWithLiveWeather.scenarioTimeLabel).toMatch(
        /^Scenario fog event at \d{2}:\d{2} IST at (HWH|CNB|MB) \(\+\d+m, not now\)$/
      );
      expect(vmWithLiveWeather.timetableBasisLabel).toBe("Timetable: approximate");
    }
  });

  it("renders neutral 'Live weather unavailable' when Open-Meteo fetch fails while keeping scenario label", async () => {
    clearFogWeatherCache();
    const refNow = new Date("2026-12-19T14:00:00.000Z");
    const { trips } = createSeedState(refNow);
    const bbs = trips[0];

    const failingFetch: typeof fetch = async () => {
      throw new Error("Simulated Open-Meteo network failure");
    };
    const weatherResult = await fetchJunctionFogWeather(bbs.leg1.toCode, failingFetch);
    expect(weatherResult.source).toBe("SIMULATED_FALLBACK");

    const vm = buildTripCardViewModel(
      { ...bbs, liveWeather: weatherResult },
      refNow.getTime()
    );
    expect(vm.liveNowLabel).toBe("Live weather unavailable");
    expect(vm.scenarioTimeLabel).toMatch(
      /^Scenario fog event at \d{2}:\d{2} IST at HWH \(\+\d+m, not now\)$/
    );
  });
});
