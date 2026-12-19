import { UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { createHash } from "node:crypto";

export interface DynamoUpdateSender {
  send: (command: UpdateCommand) => Promise<unknown>;
}

interface MemoryRateBucket {
  windowEpoch: number;
  count: number;
}

declare global {
  var __foglineRateBuckets: Map<string, MemoryRateBucket> | undefined;
}

function getMemoryRateBuckets(): Map<string, MemoryRateBucket> {
  if (!globalThis.__foglineRateBuckets) {
    globalThis.__foglineRateBuckets = new Map();
  }
  return globalThis.__foglineRateBuckets;
}

export function extractClientRateBucketKey(params: {
  forwardedFor?: string | null;
  uiToken?: string | null;
  routeGroup?: string;
}): string {
  const ip =
    params.forwardedFor?.split(",")[0]?.trim() ||
    "unknown-ip";
  const tokenHash = params.uiToken
    ? createHash("sha256").update(params.uiToken).digest("hex").slice(0, 12)
    : "anon";
  const group = params.routeGroup || "mutating";
  return `${group}:${ip}:${tokenHash}`;
}

export async function checkMutatingRateLimit(params: {
  bucketKey: string;
  limitPerMinute?: number;
  nowMs?: number;
  dynamoClient?: DynamoUpdateSender | null;
  tableName?: string | null;
}): Promise<{
  allowed: boolean;
  remaining: number;
  limit: number;
  retryAfterSec: number;
}> {
  const limit = params.limitPerMinute ?? 8;
  const nowMs = params.nowMs ?? Date.now();
  const windowEpoch = Math.floor(nowMs / 60_000);
  const retryAfterSec = Math.max(
    1,
    Math.ceil(((windowEpoch + 1) * 60_000 - nowMs) / 1000)
  );

  // Fast warm-container guard first
  const memMap = getMemoryRateBuckets();
  const existing = memMap.get(params.bucketKey);
  const memCount =
    existing && existing.windowEpoch === windowEpoch ? existing.count + 1 : 1;

  if (memCount > limit) {
    return {
      allowed: false,
      remaining: 0,
      limit,
      retryAfterSec,
    };
  }
  memMap.set(params.bucketKey, { windowEpoch, count: memCount });

  // Durable DynamoDB atomic counter so limits hold across cold Lambda containers
  if (params.dynamoClient && params.tableName) {
    const rateId = `ratelimit#${params.bucketKey}#m-${windowEpoch}`;
    const ttlSec = (windowEpoch + 3) * 60;
    try {
      await params.dynamoClient.send(
        new UpdateCommand({
          TableName: params.tableName,
          Key: { id: rateId },
          UpdateExpression:
            "SET itemType = :it, expiresAt = if_not_exists(expiresAt, :ttl) ADD reqCount :one",
          ConditionExpression:
            "attribute_not_exists(reqCount) OR reqCount < :lim",
          ExpressionAttributeValues: {
            ":it": "RATE_LIMIT",
            ":ttl": ttlSec,
            ":one": 1,
            ":lim": limit,
          },
        })
      );
    } catch (err) {
      const errName = err instanceof Error ? err.name : "";
      if (
        errName === "ConditionalCheckFailedException" ||
        (err instanceof Error &&
          err.message.includes("ConditionalCheckFailedException"))
      ) {
        memMap.set(params.bucketKey, { windowEpoch, count: limit + 1 });
        return {
          allowed: false,
          remaining: 0,
          limit,
          retryAfterSec,
        };
      }
      // On transient DynamoDB network error, fall back to memory bucket already incremented
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - memCount),
    limit,
    retryAfterSec,
  };
}

export function resetMemoryRateLimitsForTests(): void {
  globalThis.__foglineRateBuckets = new Map();
}
