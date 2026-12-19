import { describe, expect, it } from "vitest";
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
});
