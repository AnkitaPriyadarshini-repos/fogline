export interface JunctionCoordinates {
  code: string;
  name: string;
  lat: number;
  lon: number;
}

export interface JunctionFogWeather {
  stationCode: string;
  stationName: string;
  source: "OPEN_METEO" | "SIMULATED_FALLBACK";
  visibilityMeters: number;
  relativeHumidityPct: number;
  weatherCode: number;
  weatherSummary: string;
  observedAt: string;
}

export const JUNCTION_COORDINATES: Record<string, JunctionCoordinates> = {
  MB: { code: "MB", name: "Moradabad Jn", lat: 28.8386, lon: 78.7733 },
  CNB: { code: "CNB", name: "Kanpur Central", lat: 26.4547, lon: 80.351 },
  HWH: { code: "HWH", name: "Howrah Jn", lat: 22.5839, lon: 88.3426 },
};

const CACHE_TTL_MS = 5 * 60_000;
const FETCH_TIMEOUT_MS = 3000;

interface CacheEntry {
  expiresAt: number;
  weather: JunctionFogWeather;
}

declare global {
  var __foglineWeatherCache: Map<string, CacheEntry> | undefined;
}

function getWeatherCache(): Map<string, CacheEntry> {
  if (!globalThis.__foglineWeatherCache) {
    globalThis.__foglineWeatherCache = new Map<string, CacheEntry>();
  }
  return globalThis.__foglineWeatherCache;
}

export function clearFogWeatherCache(): void {
  getWeatherCache().clear();
}

export function describeWmoWeatherCode(code: number): string {
  if (code === 45 || code === 48) return "Fog / Freezing Fog";
  if (code === 0) return "Clear Sky";
  if (code >= 1 && code <= 3) return "Partly Cloudy / Haze";
  if (code >= 51 && code <= 57) return "Drizzle / Mist";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 80 && code <= 99) return "Showers / Squall";
  return `WMO Code ${code}`;
}

export function buildSimulatedFallbackWeather(
  stationCode: string,
  nowIso: string = new Date().toISOString()
): JunctionFogWeather {
  const code = stationCode.trim().toUpperCase();
  const meta = JUNCTION_COORDINATES[code];
  const isDense = code === "MB" || code === "CNB";
  const visibilityMeters = isDense ? 65 : code === "HWH" ? 160 : 350;
  const relativeHumidityPct = isDense ? 94 : code === "HWH" ? 86 : 74;
  return {
    stationCode: code,
    stationName: meta?.name ?? code,
    source: "SIMULATED_FALLBACK",
    visibilityMeters,
    relativeHumidityPct,
    weatherCode: isDense ? 45 : 3,
    weatherSummary: isDense ? "Simulated Dense Winter Fog" : "Simulated Mist",
    observedAt: nowIso,
  };
}

export function parseOpenMeteoCurrentPayload(
  stationCode: string,
  payload: unknown
): JunctionFogWeather | null {
  if (!payload || typeof payload !== "object") return null;
  const current = (payload as { current?: Record<string, unknown> }).current;
  if (!current || typeof current !== "object") return null;

  const rawVisibility = current.visibility;
  const rawHumidity = current.relative_humidity_2m;
  const rawWeatherCode = current.weather_code;

  if (typeof rawVisibility !== "number" || !Number.isFinite(rawVisibility)) {
    return null;
  }

  const code = stationCode.trim().toUpperCase();
  const meta = JUNCTION_COORDINATES[code];
  const weatherCode =
    typeof rawWeatherCode === "number" && Number.isFinite(rawWeatherCode)
      ? Math.round(rawWeatherCode)
      : 0;
  const relativeHumidityPct =
    typeof rawHumidity === "number" && Number.isFinite(rawHumidity)
      ? Math.max(0, Math.min(100, Math.round(rawHumidity)))
      : 75;
  const observedAt =
    typeof current.time === "string" && current.time.trim()
      ? current.time
      : new Date().toISOString();

  return {
    stationCode: code,
    stationName: meta?.name ?? code,
    source: "OPEN_METEO",
    visibilityMeters: Math.max(10, Math.round(rawVisibility)),
    relativeHumidityPct,
    weatherCode,
    weatherSummary: describeWmoWeatherCode(weatherCode),
    observedAt,
  };
}

export async function fetchJunctionFogWeather(
  stationCode: string,
  fetchImpl: typeof fetch = fetch
): Promise<JunctionFogWeather> {
  const code = stationCode.trim().toUpperCase();
  const coords = JUNCTION_COORDINATES[code];
  if (!coords) {
    return buildSimulatedFallbackWeather(code);
  }

  const cache = getWeatherCache();
  const cached = cache.get(code);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.weather;
  }

  const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}&current=visibility,relative_humidity_2m,weather_code&timezone=Asia%2FKolkata`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetchImpl(url, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error(`Open-Meteo HTTP ${response.status}`);
    }

    const json = (await response.json()) as unknown;
    const parsed = parseOpenMeteoCurrentPayload(code, json);
    if (!parsed) {
      throw new Error("Open-Meteo payload missing current visibility");
    }

    cache.set(code, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      weather: parsed,
    });
    return parsed;
  } catch {
    const fallback = buildSimulatedFallbackWeather(code);
    cache.set(code, {
      expiresAt: Date.now() + 60_000, // Retry Open-Meteo sooner after transient failure
      weather: fallback,
    });
    return fallback;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function fetchAllCorridorJunctionWeather(
  stationCodes: string[] = ["MB", "CNB", "HWH"],
  fetchImpl: typeof fetch = fetch
): Promise<Record<string, JunctionFogWeather>> {
  const uniqueCodes = Array.from(
    new Set(stationCodes.map((s) => s.trim().toUpperCase()).filter(Boolean))
  );
  const results = await Promise.all(
    uniqueCodes.map((code) => fetchJunctionFogWeather(code, fetchImpl))
  );
  const map: Record<string, JunctionFogWeather> = {};
  for (const item of results) {
    map[item.stationCode] = item;
  }
  return map;
}
