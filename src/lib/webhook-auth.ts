import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export type WebhookAuthState =
  | "hmac-sha256-verified"
  | "hmac-sha256-failed";

export interface WebhookVerificationResult {
  ok: boolean;
  status: 200 | 401;
  webhookAuth: WebhookAuthState;
  reason?: string;
}

export function computeHmacSha256Hex(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

const UI_TOKEN_MAX_AGE_MS = 30 * 60 * 1000;

export function mintUiActionToken(
  secret?: string,
  nowMs = Date.now(),
  nonceHex?: string
): string | null {
  const trimmed = secret?.trim();
  if (!trimmed) return null;
  const ts = String(Math.floor(nowMs));
  const nonce = nonceHex ?? randomBytes(8).toString("hex");
  const sig = computeHmacSha256Hex(`fogline-ui-action:${ts}:${nonce}`, trimmed);
  return `${ts}.${nonce}.${sig}`;
}

export function verifyUiActionToken(
  tokenHeader: string | null | undefined,
  secret?: string,
  nowMs = Date.now()
): boolean {
  const trimmed = secret?.trim();
  if (!trimmed) return false;
  const raw = tokenHeader?.trim();
  if (!raw) return false;

  const parts = raw.split(".");
  if (parts.length !== 3) return false;
  const [tsStr, nonce, sigRaw] = parts;
  const providedSig = sigRaw.toLowerCase();
  if (!/^\d+$/.test(tsStr) || !/^[a-f0-9]{12,64}$/i.test(nonce)) return false;

  const ts = Number.parseInt(tsStr, 10);
  if (nowMs - ts > UI_TOKEN_MAX_AGE_MS || ts - nowMs > 60_000) {
    return false;
  }

  const expectedHex = computeHmacSha256Hex(
    `fogline-ui-action:${tsStr}:${nonce}`,
    trimmed
  ).toLowerCase();
  if (providedSig.length !== expectedHex.length) {
    return false;
  }

  return timingSafeEqual(
    Buffer.from(providedSig, "utf8"),
    Buffer.from(expectedHex, "utf8")
  );
}

/**
 * Fail-closed verification for mutating routes (/api/poll, /api/simulate, POST /api/trips):
 * accepts either X-Fogline-Signature (HMAC-SHA256 over raw body) or a short-lived
 * SSR-minted X-Fogline-Ui-Token signed with WEBHOOK_SECRET.
 */
export function verifyMutatingRequest(params: {
  rawBody: string;
  signatureHeader: string | null | undefined;
  uiTokenHeader: string | null | undefined;
  secret?: string;
  nowMs?: number;
}): WebhookVerificationResult {
  const secret = params.secret?.trim();
  if (!secret) {
    return {
      ok: false,
      status: 401,
      webhookAuth: "hmac-sha256-failed",
      reason:
        "WEBHOOK_SECRET is not configured; mutating endpoint fails closed (401 Unauthorized).",
    };
  }

  if (params.signatureHeader?.trim()) {
    return verifyWebhookSignature({
      rawBody: params.rawBody,
      signatureHeader: params.signatureHeader,
      secret,
    });
  }

  if (params.uiTokenHeader?.trim()) {
    const validUi = verifyUiActionToken(
      params.uiTokenHeader,
      secret,
      params.nowMs
    );
    if (validUi) {
      return {
        ok: true,
        status: 200,
        webhookAuth: "hmac-sha256-verified",
      };
    }
    return {
      ok: false,
      status: 401,
      webhookAuth: "hmac-sha256-failed",
      reason: "Invalid or expired X-Fogline-Ui-Token header.",
    };
  }

  return {
    ok: false,
    status: 401,
    webhookAuth: "hmac-sha256-failed",
    reason:
      "Missing X-Fogline-Signature or X-Fogline-Ui-Token header (401 Unauthorized).",
  };
}

/**
 * Fail-closed HMAC-SHA256 verification for X-Fogline-Signature using
 * crypto.timingSafeEqual. Rejects with 401 Unauthorized when WEBHOOK_SECRET
 * is unset or when the signature header is missing/invalid.
 */
export function verifyWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null | undefined;
  secret?: string;
}): WebhookVerificationResult {
  const secret = params.secret?.trim();
  if (!secret) {
    return {
      ok: false,
      status: 401,
      webhookAuth: "hmac-sha256-failed",
      reason:
        "WEBHOOK_SECRET is not configured; webhook endpoint fails closed (401 Unauthorized).",
    };
  }

  const providedRaw = params.signatureHeader?.trim();
  if (!providedRaw) {
    return {
      ok: false,
      status: 401,
      webhookAuth: "hmac-sha256-failed",
      reason: "Missing X-Fogline-Signature header.",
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
