import type { PutCommand } from "@aws-sdk/lib-dynamodb";
import { describe, expect, it } from "vitest";
import {
  acquireDynamoDbDedupeLock,
  getDedupeLockId,
  type DynamoPutSender,
} from "../dedupe-lock";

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
});
