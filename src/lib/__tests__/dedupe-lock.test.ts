import type { PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { describe, expect, it } from "vitest";
import {
  acquireDynamoDbDedupeLock,
  acquireDynamoDbSnsPublishCap,
  getDedupeLockId,
  getSnsHourlyCapId,
  resetMemorySnsCapForTests,
  type DynamoCommandSender,
  type DynamoPutSender,
} from "../dedupe-lock";
import {
  checkMutatingRateLimit,
  resetMemoryRateLimitsForTests,
} from "../rate-limit";

describe("dedupe-lock: conditional DynamoDB PutCommand deduplication", () => {
  it("acquires the alert lock with ConditionExpression when no active lock exists", async () => {
    let capturedInput: PutCommand["input"] | undefined;
    const mockClient: DynamoPutSender = {
      async send(cmd: PutCommand) {
        capturedInput = cmd.input;
        return {};
      },
    };

    const res = await acquireDynamoDbDedupeLock({
      client: mockClient,
      tableName: "FoglineTrips",
      tripId: "trip-bbs-hwh-ndls",
      currentDelayMin: 55,
      dedupeKey: "trip-bbs-hwh-ndls:TRANSITION_MISS_LIKELY:d55",
      nowIso: "2026-12-19T12:00:00.000Z",
      nowSec: 1797681600,
    });

    expect(res.acquired).toBe(true);
    expect(res.lockStatus).toBe("SENT · conditional write acquired");
    expect(capturedInput?.TableName).toBe("FoglineTrips");
    expect(capturedInput?.Item?.id).toBe(
      getDedupeLockId("trip-bbs-hwh-ndls", 55)
    );
    expect(capturedInput?.ConditionExpression).toBe(
      "attribute_not_exists(id) OR expiresAt < :nowSec"
    );
    expect(capturedInput?.ExpressionAttributeValues?.[":nowSec"]).toBe(
      1797681600
    );
  });

  it("handles ConditionalCheckFailedException cleanly as DEDUPLICATED", async () => {
    const mockClient: DynamoPutSender = {
      async send() {
        const err = new Error("The conditional request failed");
        err.name = "ConditionalCheckFailedException";
        throw err;
      },
    };

    const res = await acquireDynamoDbDedupeLock({
      client: mockClient,
      tableName: "FoglineTrips",
      tripId: "trip-bbs-hwh-ndls",
      currentDelayMin: 55,
      dedupeKey: "trip-bbs-hwh-ndls:MISS_LIKELY:d30",
      nowIso: "2026-12-19T12:05:00.000Z",
      nowSec: 1797681900,
    });

    expect(res.acquired).toBe(false);
    expect(res.lockStatus).toBe("DEDUPLICATED — ConditionalCheckFailedException");
  });

  it("enforces hourly SNS publish cap via DynamoDB UpdateCommand ConditionExpression", async () => {
    let capturedUpdate: UpdateCommand["input"] | undefined;
    const allowClient: DynamoCommandSender = {
      async send(cmd) {
        capturedUpdate = (cmd as UpdateCommand).input;
        return {};
      },
    };

    const okRes = await acquireDynamoDbSnsPublishCap({
      client: allowClient,
      tableName: "FoglineTrips",
      capPerHour: 10,
      nowIso: "2026-12-19T15:10:00.000Z",
      nowSec: 1797693000,
    });
    expect(okRes.allowed).toBe(true);
    expect(capturedUpdate?.Key?.id).toBe(
      getSnsHourlyCapId("2026-12-19T15:10:00.000Z")
    );
    expect(capturedUpdate?.ConditionExpression).toBe(
      "attribute_not_exists(publishCount) OR publishCount < :cap"
    );

    const cappedClient: DynamoCommandSender = {
      async send() {
        const err = new Error("Cap exceeded");
        err.name = "ConditionalCheckFailedException";
        throw err;
      },
    };
    const blockedRes = await acquireDynamoDbSnsPublishCap({
      client: cappedClient,
      tableName: "FoglineTrips",
      capPerHour: 10,
      nowIso: "2026-12-19T15:10:00.000Z",
      nowSec: 1797693000,
    });
    expect(blockedRes.allowed).toBe(false);
    expect(blockedRes.capStatus).toContain("CAP_EXCEEDED");
  });

  it("enforces in-memory hourly SNS publish cap and 20-burst rate limit", async () => {
    resetMemorySnsCapForTests();
    for (let i = 0; i < 3; i += 1) {
      const slot = await acquireDynamoDbSnsPublishCap({
        capPerHour: 3,
        nowIso: "2026-12-19T16:00:00.000Z",
      });
      expect(slot.allowed).toBe(true);
    }
    const overCap = await acquireDynamoDbSnsPublishCap({
      capPerHour: 3,
      nowIso: "2026-12-19T16:05:00.000Z",
    });
    expect(overCap.allowed).toBe(false);

    resetMemoryRateLimitsForTests();
    const statuses: boolean[] = [];
    for (let i = 0; i < 20; i += 1) {
      const rl = await checkMutatingRateLimit({
        bucketKey: "ui-action:1.2.3.4:scraper",
        limitPerMinute: 8,
        nowMs: 1_797_700_000_000 + i * 100,
      });
      statuses.push(rl.allowed);
    }
    expect(statuses.slice(0, 8).every(Boolean)).toBe(true);
    expect(statuses.slice(8).every((v) => !v)).toBe(true);
  });

  it("includes journey cycleId in DynamoDB lock id so consecutive daily cycles isolate cleanly", async () => {
    const lockDay1 = getDedupeLockId("trip-lko-mb-dec", 65, "2026-12-20");
    const lockDay2 = getDedupeLockId("trip-lko-mb-dec", 65, "2026-12-21");
    expect(lockDay1).toBe("dedupe#trip-lko-mb-dec#2026-12-20#bucket-60");
    expect(lockDay2).toBe("dedupe#trip-lko-mb-dec#2026-12-21#bucket-60");
    expect(lockDay1).not.toBe(lockDay2);

    let capturedItemId: unknown;
    let capturedCycleId: unknown;
    const mockClient: DynamoPutSender = {
      async send(cmd: PutCommand) {
        capturedItemId = cmd.input?.Item?.id;
        capturedCycleId = cmd.input?.Item?.cycleId;
        return {};
      },
    };
    const res = await acquireDynamoDbDedupeLock({
      client: mockClient,
      tableName: "FoglineTrips",
      tripId: "trip-lko-mb-dec",
      cycleId: "2026-12-21",
      currentDelayMin: 65,
      dedupeKey: "trip-lko-mb-dec:2026-12-21:TRANSITION_MISS_LIKELY:d65",
      nowIso: "2026-12-21T10:00:00.000Z",
      nowSec: 1797847200,
    });
    expect(res.acquired).toBe(true);
    expect(capturedItemId).toBe(lockDay2);
    expect(capturedCycleId).toBe("2026-12-21");
  });
});
