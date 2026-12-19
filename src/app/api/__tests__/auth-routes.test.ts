import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computeHmacSha256Hex, mintUiActionToken } from "@/lib/webhook-auth";

const {
  enforceRouteRateLimitMock,
  simulateTripDelayMock,
  ingestExternalWebhookMock,
} = vi.hoisted(() => ({
  enforceRouteRateLimitMock: vi.fn(async () => ({
    allowed: true,
    retryAfterSec: 60,
    limit: 8,
    remaining: 7,
  })),
  simulateTripDelayMock: vi.fn(async () => ({
    trip: { id: "trip-bbs-hwh-ndls" },
    alertEntry: null as { suppressed: boolean; reason: string } | null,
    mode: "AWS LIVE",
    publishCapReached: false,
    resetAt: undefined as string | undefined,
    retryAfterSec: undefined as number | undefined,
  })),
  ingestExternalWebhookMock: vi.fn(async () => ({
    source: "NTES",
    mode: "AWS LIVE",
    trip: { id: "trip-bbs-hwh-ndls" },
    alertEntry: null as { suppressed: boolean; reason: string } | null,
    publishCapReached: false,
    resetAt: undefined as string | undefined,
    retryAfterSec: undefined as number | undefined,
  })),
}));

vi.mock("@/lib/store", () => ({
  enforceRouteRateLimit: enforceRouteRateLimitMock,
  pollAllViaEventBridge: vi.fn(async () => ({
    polledCount: 3,
    suppressedCount: 0,
    snapshot: { mode: "AWS LIVE", region: "ap-southeast-2", count: 3, trips: [], alertLog: [], scenarioAnchoredAt: "2026-12-19T15:00:00.000Z", lastPolledAt: "2026-12-19T15:00:00.000Z" },
  })),
  simulateTripDelay: simulateTripDelayMock,
  getStoreSnapshot: vi.fn(async () => ({
    mode: "AWS LIVE",
    region: "ap-southeast-2",
    count: 3,
    trips: [],
    alertLog: [],
    scenarioAnchoredAt: "2026-12-19T15:00:00.000Z",
    lastPolledAt: "2026-12-19T15:00:00.000Z",
  })),
  createTrip: vi.fn(async () => ({ trip: { id: "trip-custom" }, mode: "AWS LIVE", publishCapReached: false })),
  ingestExternalWebhook: ingestExternalWebhookMock,
  reanchorScenarioClock: vi.fn(async () => ({
    scenarioAnchoredAt: "2026-12-19T15:00:00.000Z",
    snapshot: { mode: "AWS LIVE", region: "ap-southeast-2", count: 3, trips: [], alertLog: [], scenarioAnchoredAt: "2026-12-19T15:00:00.000Z", lastPolledAt: "2026-12-19T15:00:00.000Z" },
  })),
}));

import { POST as pollPOST } from "../poll/route";
import { POST as reanchorPOST } from "../reanchor/route";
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

  it("returns 429 Too Many Requests with Retry-After header and resetAt body on rate limit or SNS publish cap", async () => {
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
    const pollBody = (await pollLimited.json()) as { error: string; resetAt: string; rateLimited: boolean };
    expect(pollBody.error).toMatch(/^Demo alert cap reached\. Alerts resume at \d{2}:\d{2} IST$/);
    expect(Number.isNaN(Date.parse(pollBody.resetAt))).toBe(false);
    expect(pollBody.rateLimited).toBe(true);

    // Unsigned /api/reanchor also fails closed (401), valid UI token returns 200
    const unauthReanchor = await reanchorPOST(
      new Request("http://localhost/api/reanchor", { method: "POST", body: "{}" })
    );
    expect(unauthReanchor.status).toBe(401);

    // Rate-limited /api/reanchor returns 429 with Retry-After header and resetAt body
    enforceRouteRateLimitMock.mockResolvedValueOnce({
      allowed: false,
      retryAfterSec: 33,
      limit: 8,
      remaining: 0,
    });
    const reanchorLimited = await reanchorPOST(
      new Request("http://localhost/api/reanchor", {
        method: "POST",
        headers: { "X-Fogline-Ui-Token": uiToken },
        body: "{}",
      })
    );
    expect(reanchorLimited.status).toBe(429);
    expect(reanchorLimited.headers.get("Retry-After")).toBe("33");
    const reanchorLimitedBody = (await reanchorLimited.json()) as {
      error: string;
      resetAt: string;
      rateLimited: boolean;
    };
    expect(reanchorLimitedBody.error).toMatch(
      /^Demo alert cap reached\. Alerts resume at \d{2}:\d{2} IST$/
    );
    expect(Number.isNaN(Date.parse(reanchorLimitedBody.resetAt))).toBe(false);
    expect(reanchorLimitedBody.rateLimited).toBe(true);

    // Hourly SNS publish cap (10/hr) returns 429 with Retry-After + resetAt + message
    simulateTripDelayMock.mockResolvedValueOnce({
      trip: { id: "trip-bbs-hwh-ndls" },
      alertEntry: { suppressed: true, reason: "CAP_EXCEEDED" },
      mode: "AWS LIVE",
      publishCapReached: true,
      resetAt: "2026-12-19T18:00:00.000Z",
      retryAfterSec: 1200,
    });
    const capRes = await simulatePOST(
      new Request("http://localhost/api/simulate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Fogline-Ui-Token": uiToken,
        },
        body: JSON.stringify({ tripId: "trip-bbs-hwh-ndls", deltaMin: 45 }),
      })
    );
    expect(capRes.status).toBe(429);
    expect(capRes.headers.get("Retry-After")).toBe("1200");
    const capBody = (await capRes.json()) as {
      error: string;
      resetAt: string;
      capReached: boolean;
    };
    expect(capBody.error).toBe("Demo alert cap reached. Alerts resume at 23:30 IST");
    expect(capBody.resetAt).toBe("2026-12-19T18:00:00.000Z");
    expect(capBody.capReached).toBe(true);
  });
});
