import "dotenv/config";
import { Department, TokenPurpose, UserRole } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

const { sendMock } = vi.hoisted(() => ({
  sendMock: vi.fn(),
}));

vi.mock("resend", () => ({
  Resend: class MockResend {
    emails = {
      send: sendMock,
    };
  },
}));

import { POST as forgotPasswordPost } from "@/app/api/auth/forgot-password/route";
import { POST as resetPasswordPost } from "@/app/api/auth/reset-password/route";
import { prisma } from "@/lib/prisma";
import { clearRateLimit } from "@/lib/rate-limit";
import { AuthActor } from "@/lib/rbac";
import { hashPassword, hashToken } from "@/lib/security";
import { loginWithPassword } from "@/services/auth-service";
import { createUser, resendUserInvitation } from "@/services/user-service";

const RUN_TAG = `pwreset-${Date.now()}`;
const TEST_EMAIL = `${RUN_TAG}@zyra-test.internal`;
const NONEXISTENT_EMAIL = `missing-${RUN_TAG}@zyra-test.internal`;
const INITIAL_PASSWORD = "InitialPass!2026";
const NEW_PASSWORD = "RotatedPass!2026";

describe("Password Reset & Email Delivery Integration (Mocked Resend)", () => {
  let userId: string;
  const origAppUrl = process.env.APP_URL;
  const origEmailFrom = process.env.EMAIL_FROM;
  const origResendKey = process.env.RESEND_API_KEY;
  const origTestUseResend = process.env.ZYRA_TEST_USE_RESEND;

  beforeAll(async () => {
    const leftover = await prisma.user.findMany({
      where: {
        OR: [
          { email: { startsWith: "pwreset-" } },
          { email: { startsWith: "pending-pwreset-" } },
        ],
      },
      select: { id: true },
    });
    if (leftover.length > 0) {
      const ids = leftover.map((u) => u.id);
      await prisma.auditLog.deleteMany({
        where: { OR: [{ actorId: { in: ids } }, { targetId: { in: ids } }] },
      });
      await prisma.passwordResetToken.deleteMany({ where: { userId: { in: ids } } });
      await prisma.session.deleteMany({ where: { userId: { in: ids } } });
      await prisma.attendanceSession.deleteMany({ where: { userId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }

    const created = await prisma.user.create({
      data: {
        name: "Reset Tester",
        email: TEST_EMAIL,
        passwordHash: await hashPassword(INITIAL_PASSWORD),
        passwordSetAt: new Date(),
        role: UserRole.EMPLOYEE,
        employeeId: `RESET-TESTER-${String(Date.now()).slice(-4)}`,
        department: Department.TECHNICAL,
        jobTitle: "QA Engineer",
        isActive: true,
      },
      select: { id: true },
    });
    userId = created.id;
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({
      where: { OR: [{ actorId: userId }, { targetId: userId }] },
    });
    await prisma.passwordResetToken.deleteMany({ where: { userId } });
    await prisma.session.deleteMany({ where: { userId } });
    await prisma.attendanceSession.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NODE_ENV", "production");
    process.env.ZYRA_TEST_USE_RESEND = "1";
    process.env.APP_URL = "https://zyra-frontend.onrender.com";
    process.env.EMAIL_FROM = "Zyra Workforce <noreply@zyra-portal.example>";
    process.env.RESEND_API_KEY = "re_mocked_key_987654";

    clearRateLimit("reset:ip:203.0.113.10");
    clearRateLimit(`reset:email:${TEST_EMAIL}`);
    clearRateLimit(`reset:email:${NONEXISTENT_EMAIL}`);
    clearRateLimit("consume-reset:ip:203.0.113.10");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    process.env.APP_URL = origAppUrl;
    process.env.EMAIL_FROM = origEmailFrom;
    process.env.RESEND_API_KEY = origResendKey;
    process.env.ZYRA_TEST_USE_RESEND = origTestUseResend;
  });

  function makeRequest(path: string, body: unknown, ip = "203.0.113.10") {
    return new NextRequest(`https://zyra-frontend.onrender.com${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://zyra-frontend.onrender.com",
        "x-forwarded-for": ip,
        "x-forwarded-host": "zyra-frontend.onrender.com",
        "x-forwarded-proto": "https",
      },
      body: JSON.stringify(body),
    });
  }

  test("Handles reset requests for existing vs nonexistent users without account enumeration, hashes/expires/invalidates tokens, and verifies password change", async () => {
    sendMock.mockResolvedValue({
      data: { id: "email_reset_1" },
      error: null,
    });

    // 1. Existing user request
    const existingRes = await forgotPasswordPost(
      makeRequest("/api/auth/forgot-password", { email: TEST_EMAIL })
    );
    expect(existingRes.status).toBe(200);
    const existingJson = await existingRes.json();

    // 2. Nonexistent user request returns identical generic 200 message
    const missingRes = await forgotPasswordPost(
      makeRequest("/api/auth/forgot-password", { email: NONEXISTENT_EMAIL })
    );
    expect(missingRes.status).toBe(200);
    const missingJson = await missingRes.json();
    expect(existingJson.message).toBe(missingJson.message);
    expect(sendMock).toHaveBeenCalledTimes(1);

    // Extract raw token from mocked email payload
    const firstPayload = sendMock.mock.calls[0]![0] as {
      html: string;
      text: string;
      to: string[];
      from: string;
    };
    expect(firstPayload.to).toEqual([TEST_EMAIL]);
    expect(firstPayload.from).toBe("Zyra Workforce <noreply@zyra-portal.example>");

    const urlMatch = firstPayload.text.match(
      /https:\/\/zyra-frontend\.onrender\.com\/reset-password\?token=([^\s]+)/
    );
    expect(urlMatch).not.toBeNull();
    const firstRawToken = decodeURIComponent(urlMatch![1]!);

    // Verify stored hashed token (never plaintext) & ~60 min expiration
    const firstDbToken = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(firstRawToken) },
    });
    expect(firstDbToken).not.toBeNull();
    expect(firstDbToken!.tokenHash).not.toBe(firstRawToken);
    expect(firstDbToken!.usedAt).toBeNull();
    const ttlMinutes =
      (firstDbToken!.expiresAt.getTime() - firstDbToken!.createdAt.getTime()) /
      60_000;
    expect(ttlMinutes).toBeCloseTo(60, 0);

    // 3. Requesting a new reset token invalidates previous unused token
    sendMock.mockResolvedValueOnce({
      data: { id: "email_reset_2" },
      error: null,
    });
    const secondRes = await forgotPasswordPost(
      makeRequest("/api/auth/forgot-password", { email: TEST_EMAIL })
    );
    expect(secondRes.status).toBe(200);

    const invalidatedFirst = await prisma.passwordResetToken.findUniqueOrThrow({
      where: { id: firstDbToken!.id },
    });
    expect(invalidatedFirst.usedAt).not.toBeNull();

    // Invalidated previous token is rejected
    const oldTokenAttempt = await resetPasswordPost(
      makeRequest("/api/auth/reset-password", {
        token: firstRawToken,
        password: NEW_PASSWORD,
        confirmPassword: NEW_PASSWORD,
      })
    );
    expect(oldTokenAttempt.status).toBe(400);

    // Consume second valid token
    const secondPayload = sendMock.mock.calls[1]![0] as { text: string };
    const secondRawToken = decodeURIComponent(
      secondPayload.text.match(
        /https:\/\/zyra-frontend\.onrender\.com\/reset-password\?token=([^\s]+)/
      )![1]!
    );

    const consumeRes = await resetPasswordPost(
      makeRequest("/api/auth/reset-password", {
        token: secondRawToken,
        password: NEW_PASSWORD,
        confirmPassword: NEW_PASSWORD,
      })
    );
    expect(consumeRes.status).toBe(200);

    // Token cannot be reused
    const reuseRes = await resetPasswordPost(
      makeRequest("/api/auth/reset-password", {
        token: secondRawToken,
        password: "AnotherStrong!2026",
        confirmPassword: "AnotherStrong!2026",
      })
    );
    expect(reuseRes.status).toBe(400);

    // Old password no longer works; new password works
    clearRateLimit(`login:account:${TEST_EMAIL}`);
    clearRateLimit("login:ip:127.0.0.1");
    await expect(
      loginWithPassword({
        email: TEST_EMAIL,
        password: INITIAL_PASSWORD,
        rememberMe: false,
        ipAddress: "127.0.0.1",
      })
    ).rejects.toMatchObject({ statusCode: 401 });

    const loginSuccess = await loginWithPassword({
      email: TEST_EMAIL,
      password: NEW_PASSWORD,
      rememberMe: false,
      ipAddress: "127.0.0.1",
    });
    expect(loginSuccess.user.email).toBe(TEST_EMAIL);

    // Invalid token rejected
    const badTokenRes = await resetPasswordPost(
      makeRequest("/api/auth/reset-password", {
        token: "completely-invalid-token-1234567890",
        password: NEW_PASSWORD,
        confirmPassword: NEW_PASSWORD,
      })
    );
    expect(badTokenRes.status).toBe(400);

    // Expired token rejected
    const expiredRaw = "expired-raw-token-value-1234567890";
    await prisma.passwordResetToken.create({
      data: {
        userId,
        tokenHash: hashToken(expiredRaw),
        purpose: TokenPurpose.PASSWORD_RESET,
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expiredRes = await resetPasswordPost(
      makeRequest("/api/auth/reset-password", {
        token: expiredRaw,
        password: NEW_PASSWORD,
        confirmPassword: NEW_PASSWORD,
      })
    );
    expect(expiredRes.status).toBe(400);
  });

  test("Returns 502 when Resend fails instead of falsely reporting email delivery success", async () => {
    sendMock.mockResolvedValue({
      data: null,
      error: {
        name: "application_error",
        message: "Resend temporary failure",
        statusCode: 500,
      },
    });

    const res = await forgotPasswordPost(
      makeRequest("/api/auth/forgot-password", { email: TEST_EMAIL }, "203.0.113.20")
    );
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error?.code).toBe("PROVIDER_ERROR");
    clearRateLimit("reset:ip:203.0.113.20");
  });

  test("Enforces rate limiting on forgot-password endpoint", async () => {
    sendMock.mockResolvedValue({
      data: { id: "email_rl" },
      error: null,
    });

    for (let i = 0; i < 5; i += 1) {
      const r = await forgotPasswordPost(
        makeRequest(
          "/api/auth/forgot-password",
          { email: NONEXISTENT_EMAIL },
          "203.0.113.30"
        )
      );
      expect(r.status).toBe(200);
    }

    const limited = await forgotPasswordPost(
      makeRequest(
        "/api/auth/forgot-password",
        { email: NONEXISTENT_EMAIL },
        "203.0.113.30"
      )
    );
    expect(limited.status).toBe(429);
    clearRateLimit("reset:ip:203.0.113.30");
  });

  test("Resending invite rotates unused invite token, delivers via mocked Resend, and rejects already-activated accounts", async () => {
    const adminActor: AuthActor = {
      id: userId,
      employeeId: null,
      name: "Test Admin",
      email: "admin-actor@zyra-test.internal",
      role: UserRole.ADMIN,
      department: null,
      jobTitle: "Administrator",
      managerId: null,
      isActive: true,
    };

    const pendingEmail = `pending-${RUN_TAG}@zyra-test.internal`;
    sendMock.mockResolvedValueOnce({
      data: null,
      error: {
        name: "validation_error",
        message: "Domain not verified",
        statusCode: 403,
      },
    });

    const existingManager = await prisma.user.findFirst({
      where: {
        isActive: true,
        department: { not: null },
        role: { notIn: [UserRole.ADMIN, UserRole.EMPLOYEE] },
      },
      select: { department: true },
    });

    const created = existingManager?.department
      ? await createUser(adminActor, {
          name: "Pending Employee",
          email: pendingEmail,
          role: UserRole.EMPLOYEE,
          department: existingManager.department,
          jobTitle: "Operations Specialist",
        })
      : await createUser(adminActor, {
          name: "Pending Manager",
          email: pendingEmail,
          role: UserRole.FINANCE_MANAGER,
          department: Department.FINANCE,
          jobTitle: "Finance Lead",
        });

    try {
      expect(created.invitationEmailSent).toBe(false);
      expect(created.invitationEmailErrorCode).toBe("DOMAIN_NOT_VERIFIED");
      expect(created.invitationEmailError).toContain("domain is not verified");

      sendMock.mockResolvedValueOnce({
        data: { id: "invite_resent_1" },
        error: null,
      });

      const resent = await resendUserInvitation(adminActor, created.user.id);
      expect(resent.sent).toBe(true);
      expect(resent.emailId).toBe("invite_resent_1");

      // Already-activated account cannot resend invite
      await expect(resendUserInvitation(adminActor, userId)).rejects.toMatchObject({
        statusCode: 400,
        code: "INVITE_ALREADY_ACCEPTED",
      });
    } finally {
      await prisma.auditLog.deleteMany({
        where: { OR: [{ actorId: created.user.id }, { targetId: created.user.id }] },
      });
      await prisma.passwordResetToken.deleteMany({ where: { userId: created.user.id } });
      await prisma.user.deleteMany({ where: { id: created.user.id } });
    }
  });
});
