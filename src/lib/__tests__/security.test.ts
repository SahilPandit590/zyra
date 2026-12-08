import { afterEach, describe, expect, test, vi } from "vitest";
import { shouldUseSecureCookies } from "../auth";
import { resolveSandboxDeliveryRecipient } from "../email";
import { checkRateLimit, clearRateLimit } from "../rate-limit";
import {
  generateSecureToken,
  hashPassword,
  hashToken,
  validatePasswordStrength,
  verifyPassword,
} from "../security";

describe("security helpers", () => {
  test("hashes and verifies passwords with Argon2id", async () => {
    const hash = await hashPassword("StrongPass!123");
    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword("StrongPass!123", hash)).toBe(true);
    expect(await verifyPassword("WrongPass!123", hash)).toBe(false);
  });

  test("hashes tokens deterministically without storing plaintext", () => {
    const token = generateSecureToken();
    const digestA = hashToken(token);
    const digestB = hashToken(token);
    expect(token.length).toBeGreaterThanOrEqual(32);
    expect(digestA).toHaveLength(64);
    expect(digestA).toBe(digestB);
    expect(digestA).not.toBe(token);
  });

  test("validates password complexity", () => {
    expect(validatePasswordStrength("short")).not.toBeNull();
    expect(validatePasswordStrength("lowercaseonly1!")).not.toBeNull();
    expect(validatePasswordStrength("UPPERCASEONLY1!")).not.toBeNull();
    expect(validatePasswordStrength("NoNumbersHere!")).not.toBeNull();
    expect(validatePasswordStrength("NoSpecialChar123")).not.toBeNull();
    expect(validatePasswordStrength("ValidPass!2026")).toBeNull();
  });

  test("rate limiter enforces window limits", () => {
    const key = `test-limit-${Date.now()}`;
    clearRateLimit(key);
    expect(checkRateLimit(key, 2, 10000, 1000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 10000, 2000).allowed).toBe(true);
    const blocked = checkRateLimit(key, 2, 10000, 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    clearRateLimit(key);
  });

  describe("session cookie HTTPS detection", () => {
    const origAppUrl = process.env.APP_URL;
    const origSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    const origOverride = process.env.SESSION_COOKIE_SECURE;

    afterEach(() => {
      process.env.APP_URL = origAppUrl;
      process.env.NEXT_PUBLIC_SITE_URL = origSiteUrl;
      process.env.SESSION_COOKIE_SECURE = origOverride;
    });

    test("uses Secure flag when behind an HTTPS reverse proxy header", () => {
      delete process.env.SESSION_COOKIE_SECURE;
      process.env.APP_URL = "http://localhost:3000";
      const httpsReq = {
        headers: new Headers({ "x-forwarded-proto": "https, http" }),
      };
      expect(shouldUseSecureCookies(httpsReq)).toBe(true);
    });

    test("uses non-Secure cookie on plain localhost HTTP unless overridden", () => {
      delete process.env.SESSION_COOKIE_SECURE;
      process.env.APP_URL = "http://localhost:3000";
      const httpReq = { headers: new Headers() };
      expect(shouldUseSecureCookies(httpReq)).toBe(false);

      process.env.SESSION_COOKIE_SECURE = "true";
      expect(shouldUseSecureCookies(httpReq)).toBe(true);
    });

    test("enables Secure cookies automatically for HTTPS APP_URL", () => {
      delete process.env.SESSION_COOKIE_SECURE;
      process.env.APP_URL = "https://zyra.example.com";
      expect(shouldUseSecureCookies()).toBe(true);
    });
  });

  describe("Resend sandbox email routing", () => {
    const origFrom = process.env.EMAIL_FROM;
    const origLegacyFrom = process.env.RESEND_FROM_EMAIL;
    const origSandbox = process.env.RESEND_SANDBOX_TO;
    const origNodeEnv = process.env.NODE_ENV;

    afterEach(() => {
      process.env.EMAIL_FROM = origFrom;
      process.env.RESEND_FROM_EMAIL = origLegacyFrom;
      process.env.RESEND_SANDBOX_TO = origSandbox;
      vi.stubEnv("NODE_ENV", origNodeEnv ?? "test");
    });

    test("routes @resend.dev emails to RESEND_SANDBOX_TO in non-production when configured", () => {
      vi.stubEnv("NODE_ENV", "development");
      process.env.EMAIL_FROM = "Zyra Workforce <onboarding@resend.dev>";
      process.env.RESEND_SANDBOX_TO = "owner@example.com";
      expect(resolveSandboxDeliveryRecipient("user@other.com")).toEqual({
        recipient: "owner@example.com",
        isSandboxRedirect: true,
      });
    });

    test("ignores RESEND_SANDBOX_TO once a verified custom domain sender is configured", () => {
      vi.stubEnv("NODE_ENV", "development");
      process.env.EMAIL_FROM = "Zyra <no-reply@zyra.example.com>";
      process.env.RESEND_SANDBOX_TO = "owner@example.com";
      expect(resolveSandboxDeliveryRecipient("user@other.com")).toEqual({
        recipient: "user@other.com",
        isSandboxRedirect: false,
      });
    });
  });
});
