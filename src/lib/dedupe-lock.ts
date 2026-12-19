import { PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";

export interface DynamoPutSender {
  send: (command: PutCommand) => Promise<unknown>;
}

export interface DynamoCommandSender {
  send: (command: PutCommand | UpdateCommand) => Promise<unknown>;
}

export const DEFAULT_SNS_HOURLY_CAP = 10;

declare global {
  var __foglineSnsHourlyCounts: Map<string, number> | undefined;
}

function getMemorySnsHourlyCounts(): Map<string, number> {
  if (!globalThis.__foglineSnsHourlyCounts) {
    globalThis.__foglineSnsHourlyCounts = new Map();
  }
  return globalThis.__foglineSnsHourlyCounts;
}

export function getSnsHourlyCapId(nowIso: string): string {
  // e.g. "2026-12-19T15:10:00.000Z" -> "sns-cap#2026-12-19T15"
  return `sns-cap#${nowIso.slice(0, 13)}`;
}

export async function acquireDynamoDbSnsPublishCap(params: {
  client?: DynamoCommandSender | null;
  tableName?: string | null;
  capPerHour?: number;
  nowIso: string;
  nowSec?: number;
}): Promise<{
  allowed: boolean;
  capStatus: string;
  resetAt: string;
  retryAfterSec: number;
}> {
  const cap = params.capPerHour ?? DEFAULT_SNS_HOURLY_CAP;
  const capId = getSnsHourlyCapId(params.nowIso);
  const parsedNowMs = Date.parse(params.nowIso);
  const baseNowMs = Number.isNaN(parsedNowMs) ? Date.now() : parsedNowMs;
  const nowSec = params.nowSec ?? Math.floor(baseNowMs / 1000);
  const nextHourMs = (Math.floor(baseNowMs / 3600_000) + 1) * 3600_000;
  const resetAt = new Date(nextHourMs).toISOString();
  const retryAfterSec = Math.max(1, Math.ceil((nextHourMs - baseNowMs) / 1000));

  if (params.client && params.tableName) {
    try {
      await params.client.send(
        new UpdateCommand({
          TableName: params.tableName,
          Key: { id: capId },
          UpdateExpression:
            "SET itemType = :it, expiresAt = if_not_exists(expiresAt, :ttl), updatedAt = :nowIso ADD publishCount :one",
          ConditionExpression:
            "attribute_not_exists(publishCount) OR publishCount < :cap",
          ExpressionAttributeValues: {
            ":it": "SNS_CAP",
            ":ttl": nowSec + 7200,
            ":nowIso": params.nowIso,
            ":one": 1,
            ":cap": cap,
          },
        })
      );
      return {
        allowed: true,
        capStatus: `SNS hourly cap slot acquired (<${cap}/hr)`,
        resetAt,
        retryAfterSec,
      };
    } catch (err) {
      const errName = err instanceof Error ? err.name : "";
      if (
        errName === "ConditionalCheckFailedException" ||
        (err instanceof Error &&
          err.message.includes("ConditionalCheckFailedException"))
      ) {
        return {
          allowed: false,
          capStatus: `CAP_EXCEEDED — hourly SNS publish cap (${cap}/hr) reached`,
          resetAt,
          retryAfterSec,
        };
      }
      // Fall through to in-memory cap on transient DynamoDB error
    }
  }

  const mem = getMemorySnsHourlyCounts();
  const prev = mem.get(capId) ?? 0;
  if (prev >= cap) {
    return {
      allowed: false,
      capStatus: `CAP_EXCEEDED — hourly SNS publish cap (${cap}/hr) reached`,
      resetAt,
      retryAfterSec,
    };
  }
  mem.set(capId, prev + 1);
  return {
    allowed: true,
    capStatus: `SNS hourly cap slot acquired (${prev + 1}/${cap} this hr)`,
    resetAt,
    retryAfterSec,
  };
}

export function resetMemorySnsCapForTests(): void {
  globalThis.__foglineSnsHourlyCounts = new Map();
}

export function getDedupeLockId(
  tripId: string,
  delayMin: number,
  cycleId?: string
): string {
  const bucket = Math.floor(Math.max(0, delayMin) / 30) * 30;
  return cycleId
    ? `dedupe#${tripId}#${cycleId}#bucket-${bucket}`
    : `dedupe#${tripId}#bucket-${bucket}`;
}

export async function acquireDynamoDbDedupeLock(params: {
  client: DynamoPutSender;
  tableName: string;
  tripId: string;
  cycleId?: string;
  currentDelayMin: number;
  dedupeKey: string;
  nowIso: string;
  nowSec?: number;
}): Promise<{ acquired: boolean; lockStatus: string }> {
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const lockId = getDedupeLockId(
    params.tripId,
    params.currentDelayMin,
    params.cycleId
  );
  try {
    await params.client.send(
      new PutCommand({
        TableName: params.tableName,
        Item: {
          id: lockId,
          itemType: "ALERT_LOCK",
          tripId: params.tripId,
          cycleId: params.cycleId,
          dedupeKey: params.dedupeKey,
          expiresAt: nowSec + 1800, // 30-min durable cooldown window
          updatedAt: params.nowIso,
        },
        ConditionExpression:
          "attribute_not_exists(id) OR expiresAt < :nowSec",
        ExpressionAttributeValues: {
          ":nowSec": nowSec,
        },
      })
    );
    return { acquired: true, lockStatus: "SENT · conditional write acquired" };
  } catch (err) {
    const errName = err instanceof Error ? err.name : "";
    if (
      errName === "ConditionalCheckFailedException" ||
      (err instanceof Error &&
        err.message.includes("ConditionalCheckFailedException"))
    ) {
      return {
        acquired: false,
        lockStatus: "DEDUPLICATED — ConditionalCheckFailedException",
      };
    }
    return {
      acquired: true,
      lockStatus: "SENT · state-machine fallback",
    };
  }
}

export async function releaseDynamoDbDedupeLock(params: {
  client: DynamoPutSender;
  tableName: string;
  tripId: string;
  cycleId?: string;
  delayMin: number | null;
  nowIso: string;
}): Promise<void> {
  if (params.delayMin === null) return;
  const lockId = getDedupeLockId(params.tripId, params.delayMin, params.cycleId);
  try {
    await params.client.send(
      new PutCommand({
        TableName: params.tableName,
        Item: {
          id: lockId,
          itemType: "ALERT_LOCK",
          tripId: params.tripId,
          cycleId: params.cycleId,
          expiresAt: 0,
          updatedAt: params.nowIso,
        },
      })
    );
  } catch {
    // Non-fatal on reset
  }
}
