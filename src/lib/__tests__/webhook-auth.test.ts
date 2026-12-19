import { describe, expect, it } from "vitest";
import {
  computeHmacSha256Hex,
  mintUiActionToken,
  verifyMutatingRequest,
  verifyUiActionToken,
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

  it("verifies rotating SSR-minted X-Fogline-Ui-Token and rejects expired or forged tokens", () => {
    const secret = "fogline-winter-hacks-secret";
    const now = 1_797_700_000_000;
    const tokenA = mintUiActionToken(secret, now);
    const tokenB = mintUiActionToken(secret, now);
    expect(tokenA).toBeTruthy();
    expect(tokenB).toBeTruthy();
    expect(tokenA).not.toBe(tokenB); // non-static random nonce per render
    expect(verifyUiActionToken(tokenA, secret, now + 10_000)).toBe(true);
    expect(verifyUiActionToken(tokenA, secret, now + 31 * 60_000)).toBe(
      false
    );
    expect(
      verifyUiActionToken(`${now}.abcdef123456.${"f".repeat(64)}`, secret, now)
    ).toBe(false);
    expect(mintUiActionToken(undefined, now)).toBeNull();
  });

  it("fails closed (401) for unsigned mutating requests when no signature or UI token is supplied", () => {
    const secret = "fogline-winter-hacks-secret";

    const unsigned = verifyMutatingRequest({
      rawBody: "{}",
      signatureHeader: null,
      uiTokenHeader: null,
      secret,
    });
    expect(unsigned.ok).toBe(false);
    expect(unsigned.status).toBe(401);

    const noSecret = verifyMutatingRequest({
      rawBody: "{}",
      signatureHeader: null,
      uiTokenHeader: "12345.abcd",
      secret: undefined,
    });
    expect(noSecret.ok).toBe(false);
    expect(noSecret.status).toBe(401);

    const validUiToken = mintUiActionToken(secret, 1_797_700_000_000);
    const viaUi = verifyMutatingRequest({
      rawBody: "{}",
      signatureHeader: null,
      uiTokenHeader: validUiToken,
      secret,
      nowMs: 1_797_700_005_000,
    });
    expect(viaUi.ok).toBe(true);
    expect(viaUi.status).toBe(200);
  });
});
