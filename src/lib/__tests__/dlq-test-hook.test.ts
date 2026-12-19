import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sendMock } = vi.hoisted(() => ({
  sendMock: vi.fn(async () => ({ Items: [] })),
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
});
