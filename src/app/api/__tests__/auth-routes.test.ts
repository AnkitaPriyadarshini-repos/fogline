import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computeHmacSha256Hex, mintUiActionToken } from "@/lib/webhook-auth";

const { enforceRouteRateLimitMock } = vi.hoisted(() => ({
  enforceRouteRateLimitMock: vi.fn(async () => ({
    allowed: true,
    retryAfterSec: 60,
    limit: 8,
    remaining: 7,
  })),
}));

vi.mock("@/lib/store", () => ({
  enforceRouteRateLimit: enforceRouteRateLimitMock,
  pollAllViaEventBridge: vi.fn(async () => ({
    polledCount: 3,
    suppressedCount: 0,
    snapshot: { mode: "AWS LIVE", region: "ap-southeast-2", count: 3, trips: [], alertLog: [], lastPolledAt: "2026-12-19T15:00:00.000Z" },
  })),
  simulateTripDelay: vi.fn(async () => ({
    trip: { id: "trip-bbs-hwh-ndls" },
    alertEntry: null,
    mode: "AWS LIVE",
  })),
  getStoreSnapshot: vi.fn(async () => ({
    mode: "AWS LIVE",
    region: "ap-southeast-2",
    count: 3,
    trips: [],
    alertLog: [],
    lastPolledAt: "2026-12-19T15:00:00.000Z",
  })),
  createTrip: vi.fn(async () => ({ trip: { id: "trip-custom" }, mode: "AWS LIVE" })),
  ingestExternalWebhook: vi.fn(async () => ({
    source: "NTES",
    mode: "AWS LIVE",
    trip: { id: "trip-bbs-hwh-ndls" },
    alertEntry: null,
  })),
}));

import { POST as pollPOST } from "../poll/route";
import { POST as simulatePOST } from "../simulate/route";
import { POST as tripsPOST } from "../trips/route";
import { POST as webhookPOST } from "../webhook/route";

describe("mutating API routes fail closed with 401 on unsigned POST", () => {
  const prevSecret = process.env.WEBHOOK_SECRET;

  beforeEach(() => {
    process.env.WEBHOOK_SECRET = "unit-test-fogline-secret";
  });

  afterEach(() => {
    if (prevSecret === undefined) {
      delete process.env.WEBHOOK_SECRET;
    } else {
      process.env.WEBHOOK_SECRET = prevSecret;
    }
  });

  it("returns 401 for unsigned POST to /api/poll and /api/simulate", async () => {
    const pollRes = await pollPOST(
      new Request("http://localhost/api/poll", { method: "POST", body: "{}" })
    );
    expect(pollRes.status).toBe(401);

    const simRes = await simulatePOST(
      new Request("http://localhost/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tripId: "trip-bbs-hwh-ndls", deltaMin: 45 }),
      })
    );
    expect(simRes.status).toBe(401);
  });

  it("returns 401 for unsigned POST to /api/trips and /api/webhook", async () => {
    const tripsRes = await tripsPOST(
      new Request("http://localhost/api/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
    );
    expect(tripsRes.status).toBe(401);

    const whRes = await webhookPOST(
      new Request("http://localhost/api/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trainNo: "12278", stationCode: "HWH", delayMin: 55 }),
      })
    );
    expect(whRes.status).toBe(401);
  });

  it("allows /api/poll and /api/simulate with valid X-Fogline-Signature or SSR X-Fogline-Ui-Token", async () => {
    const uiToken = mintUiActionToken("unit-test-fogline-secret")!;
    const pollUiRes = await pollPOST(
      new Request("http://localhost/api/poll", {
        method: "POST",
        headers: { "X-Fogline-Ui-Token": uiToken },
        body: "{}",
      })
    );
    expect(pollUiRes.status).toBe(200);

    const simBody = JSON.stringify({ tripId: "trip-bbs-hwh-ndls", deltaMin: 45 });
    const sig = `sha256=${computeHmacSha256Hex(simBody, "unit-test-fogline-secret")}`;
    const simSignedRes = await simulatePOST(
      new Request("http://localhost/api/simulate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Fogline-Signature": sig,
        },
        body: simBody,
      })
    );
    expect(simSignedRes.status).toBe(200);

    // /api/webhook strictly rejects X-Fogline-Ui-Token and requires X-Fogline-Signature
    const whWithUiToken = await webhookPOST(
      new Request("http://localhost/api/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Fogline-Ui-Token": uiToken,
        },
        body: simBody,
      })
    );
    expect(whWithUiToken.status).toBe(401);
  });

  it("returns 429 Too Many Requests when rate limit is exceeded", async () => {
    enforceRouteRateLimitMock.mockResolvedValueOnce({
      allowed: false,
      retryAfterSec: 45,
      limit: 8,
      remaining: 0,
    });
    const uiToken = mintUiActionToken("unit-test-fogline-secret")!;
    const pollLimited = await pollPOST(
      new Request("http://localhost/api/poll", {
        method: "POST",
        headers: { "X-Fogline-Ui-Token": uiToken },
        body: "{}",
      })
    );
    expect(pollLimited.status).toBe(429);
    expect(pollLimited.headers.get("Retry-After")).toBe("45");
  });
});
