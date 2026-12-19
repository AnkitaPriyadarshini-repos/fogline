import { PutCommand } from "@aws-sdk/lib-dynamodb";

export interface DynamoPutSender {
  send: (command: PutCommand) => Promise<unknown>;
}

export function getDedupeLockId(tripId: string, delayMin: number): string {
  const bucket = Math.floor(Math.max(0, delayMin) / 30) * 30;
  return `dedupe#${tripId}#bucket-${bucket}`;
}

export async function acquireDynamoDbDedupeLock(params: {
  client: DynamoPutSender;
  tableName: string;
  tripId: string;
  currentDelayMin: number;
  dedupeKey: string;
  nowIso: string;
  nowSec?: number;
}): Promise<{ acquired: boolean; lockStatus: string }> {
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const lockId = getDedupeLockId(params.tripId, params.currentDelayMin);
  try {
    await params.client.send(
      new PutCommand({
        TableName: params.tableName,
        Item: {
          id: lockId,
          itemType: "ALERT_LOCK",
          tripId: params.tripId,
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
  delayMin: number | null;
  nowIso: string;
}): Promise<void> {
  if (params.delayMin === null) return;
  const lockId = getDedupeLockId(params.tripId, params.delayMin);
  try {
    await params.client.send(
      new PutCommand({
        TableName: params.tableName,
        Item: {
          id: lockId,
          itemType: "ALERT_LOCK",
          tripId: params.tripId,
          expiresAt: 0,
          updatedAt: params.nowIso,
        },
      })
    );
  } catch {
    // Non-fatal on reset
  }
}
