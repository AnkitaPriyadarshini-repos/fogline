import { createHmac, timingSafeEqual } from "node:crypto";

export type WebhookAuthState =
  | "hmac-sha256-verified"
  | "hmac-sha256-failed"
  | "sandbox-open (HMAC ready via WEBHOOK_SECRET)";

export interface WebhookVerificationResult {
  ok: boolean;
  status: 200 | 401;
  webhookAuth: WebhookAuthState;
  reason?: string;
}

export function computeHmacSha256Hex(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

/**
 * Verifies X-Fogline-Signature using HMAC-SHA256 + timingSafeEqual when
 * WEBHOOK_SECRET is configured. When unset in the demo sandbox, explicitly
 * tags requests as sandbox-open rather than faking cryptographic auth.
 */
export function verifyWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null | undefined;
  secret?: string;
}): WebhookVerificationResult {
  const secret = params.secret?.trim();
  if (!secret) {
    return {
      ok: true,
      status: 200,
      webhookAuth: "sandbox-open (HMAC ready via WEBHOOK_SECRET)",
    };
  }

  const providedRaw = params.signatureHeader?.trim();
  if (!providedRaw) {
    return {
      ok: false,
      status: 401,
      webhookAuth: "hmac-sha256-failed",
      reason: "Missing X-Fogline-Signature header while WEBHOOK_SECRET is enabled.",
    };
  }

  const normalizedProvided = providedRaw.toLowerCase().startsWith("sha256=")
    ? providedRaw.slice(7).trim().toLowerCase()
    : providedRaw.toLowerCase();

  const expectedHex = computeHmacSha256Hex(params.rawBody, secret).toLowerCase();

  if (normalizedProvided.length !== expectedHex.length) {
    return {
      ok: false,
      status: 401,
      webhookAuth: "hmac-sha256-failed",
      reason: "Invalid X-Fogline-Signature length.",
    };
  }

  const providedBuf = Buffer.from(normalizedProvided, "utf8");
  const expectedBuf = Buffer.from(expectedHex, "utf8");

  if (!timingSafeEqual(providedBuf, expectedBuf)) {
    return {
      ok: false,
      status: 401,
      webhookAuth: "hmac-sha256-failed",
      reason: "Invalid X-Fogline-Signature digest.",
    };
  }

  return {
    ok: true,
    status: 200,
    webhookAuth: "hmac-sha256-verified",
  };
}
