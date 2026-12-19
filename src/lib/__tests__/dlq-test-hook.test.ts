import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sendMock } = vi.hoisted(() => ({
  sendMock: vi.fn(async (): Promise<Record<string, unknown>> => ({ Items: [] })),
}));

vi.mock("@aws-sdk/lib-dynamodb", () => ({
  DynamoDBDocumentClient: {
    from: () => ({ send: sendMock }),
  },
  GetCommand: class {},
  PutCommand: class {},
  ScanCommand: class {},
  UpdateCommand: class {},
}));

vi.mock("@aws-sdk/client-dynamodb", () => ({
  DynamoDBClient: class {},
}));

vi.mock("@aws-sdk/client-sns", () => ({
  PublishCommand: class {},
  SNSClient: class {
    send = vi.fn(async () => ({ MessageId: "mock-msg-id" }));
  },
}));

import { handler } from "../../../amplify/functions/risk-evaluator/handler";
import { createSeedState } from "../sample-routes";
import {
  STALENESS_METRIC_DIMENSION_NAME,
  STALENESS_METRIC_DIMENSION_VALUE,
  STALENESS_METRIC_NAME,
  STALENESS_METRIC_NAMESPACE,
} from "../staleness-metric";

describe("risk-evaluator: ENABLE_DLQ_TEST safety gate", () => {
  const prevFlag = process.env.ENABLE_DLQ_TEST;

  beforeEach(() => {
    sendMock.mockClear();
  });

  afterEach(() => {
    if (prevFlag === undefined) {
      delete process.env.ENABLE_DLQ_TEST;
    } else {
      process.env.ENABLE_DLQ_TEST = prevFlag;
    }
  });

  it("does NOT throw on { forceDlqTest: true } when ENABLE_DLQ_TEST is unset (production default)", async () => {
    delete process.env.ENABLE_DLQ_TEST;
    const result = await handler({ forceDlqTest: true });
    expect(result).toMatchObject({ ok: true, evaluatedCount: 0 });
  });

  it("throws when ENABLE_DLQ_TEST=true and { forceDlqTest: true } is passed", async () => {
    process.env.ENABLE_DLQ_TEST = "true";
    await expect(
      handler({ forceDlqTest: true, reason: "Owner DLQ drill" })
    ).rejects.toThrow("Owner DLQ drill");
  });

  it("does NOT throw on normal EventBridge payloads even when ENABLE_DLQ_TEST=true", async () => {
    process.env.ENABLE_DLQ_TEST = "true";
    const result = await handler({
      version: "0",
      id: "evt-1",
      "detail-type": "Scheduled Event",
      source: "aws.events",
      account: "000000000000",
      time: "2026-12-19T18:00:00Z",
      region: "ap-southeast-2",
      resources: [],
      detail: {},
    });
    expect(result).toMatchObject({ ok: true, evaluatedCount: 0 });
  });

  it("publishes MaxTripStalenessSeconds EMF metric on no-op EventBridge runs and partial single-trip runs", async () => {
    const seededTrip = createSeedState(new Date("2026-12-20T03:00:00.000Z")).trips[0];
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      // 1. EventBridge poll where no trip changes state
      sendMock.mockResolvedValueOnce({ Items: [seededTrip] });
      await handler({
        version: "0",
        id: "evt-noop",
        "detail-type": "Scheduled Event",
        source: "aws.events",
        account: "000000000000",
        time: "2026-12-20T03:00:00Z",
        region: "ap-southeast-2",
        resources: [],
        detail: {},
      });

      // 2. Direct partial run (single-trip simulate with deltaMin = 0)
      sendMock.mockResolvedValueOnce({ Item: seededTrip });
      await handler({
        mode: "SIMULATE",
        tripId: seededTrip.id,
        deltaMin: 0,
      });

      const emfLogs = logSpy.mock.calls
        .map((c) => c[0])
        .filter((arg): arg is string => typeof arg === "string" && arg.includes(STALENESS_METRIC_NAME))
        .map((line) => JSON.parse(line) as Record<string, unknown>);

      expect(emfLogs.length).toBe(2);
      for (const emf of emfLogs) {
        const meta = emf._aws as {
          CloudWatchMetrics: Array<{
            Namespace: string;
            Dimensions: string[][];
            Metrics: Array<{ Name: string; Unit: string }>;
          }>;
        };
        expect(meta.CloudWatchMetrics[0].Namespace).toBe(STALENESS_METRIC_NAMESPACE);
        expect(meta.CloudWatchMetrics[0].Dimensions).toEqual([[STALENESS_METRIC_DIMENSION_NAME]]);
        expect(meta.CloudWatchMetrics[0].Metrics[0].Name).toBe(STALENESS_METRIC_NAME);
        expect(emf[STALENESS_METRIC_DIMENSION_NAME]).toBe(STALENESS_METRIC_DIMENSION_VALUE);
        expect(typeof emf[STALENESS_METRIC_NAME]).toBe("number");
      }
    } finally {
      logSpy.mockRestore();
    }
  });
});
