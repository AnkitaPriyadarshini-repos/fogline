import { describe, expect, it } from "vitest";
import {
  computeHmacSha256Hex,
  verifyWebhookSignature,
} from "../webhook-auth";

describe("webhook-auth: fail-closed HMAC-SHA256 verification", () => {
  const sampleBody = JSON.stringify({
    trainNo: "12278",
    stationCode: "HWH",
    delayMin: 55,
  });

  it("fails closed with 401 Unauthorized when WEBHOOK_SECRET is unset", () => {
    const res = verifyWebhookSignature({
      rawBody: sampleBody,
      signatureHeader: "sha256=" + "a".repeat(64),
      secret: undefined,
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(401);
    expect(res.webhookAuth).toBe("hmac-sha256-failed");

    const blankSecret = verifyWebhookSignature({
      rawBody: sampleBody,
      signatureHeader: null,
      secret: "   ",
    });
    expect(blankSecret.ok).toBe(false);
    expect(blankSecret.status).toBe(401);
  });

  it("accepts a valid X-Fogline-Signature hex digest (raw or sha256= prefixed)", () => {
    const secret = "fogline-winter-hacks-secret";
    const hex = computeHmacSha256Hex(sampleBody, secret);

    const rawMatch = verifyWebhookSignature({
      rawBody: sampleBody,
      signatureHeader: hex,
      secret,
    });
    expect(rawMatch.ok).toBe(true);
    expect(rawMatch.webhookAuth).toBe("hmac-sha256-verified");

    const prefixedMatch = verifyWebhookSignature({
      rawBody: sampleBody,
      signatureHeader: `sha256=${hex}`,
      secret,
    });
    expect(prefixedMatch.ok).toBe(true);
    expect(prefixedMatch.webhookAuth).toBe("hmac-sha256-verified");
  });

  it("rejects missing or invalid X-Fogline-Signature with 401 when WEBHOOK_SECRET is set", () => {
    const secret = "fogline-winter-hacks-secret";

    const missing = verifyWebhookSignature({
      rawBody: sampleBody,
      signatureHeader: null,
      secret,
    });
    expect(missing.ok).toBe(false);
    expect(missing.status).toBe(401);
    expect(missing.webhookAuth).toBe("hmac-sha256-failed");

    const tampered = verifyWebhookSignature({
      rawBody: sampleBody,
      signatureHeader: `sha256=${"0".repeat(64)}`,
      secret,
    });
    expect(tampered.ok).toBe(false);
    expect(tampered.status).toBe(401);
    expect(tampered.webhookAuth).toBe("hmac-sha256-failed");
  });
});
