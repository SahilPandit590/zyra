import { Department, TokenPurpose, UserRole } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const { sendMock, mockTx, mockPrisma } = vi.hoisted(() => {
  const sendMock = vi.fn();
  const mockTx = {
    $executeRaw: vi.fn().mockResolvedValue(1),
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    passwordResetToken: {
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
  };
  const mockPrisma = {
    $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
      cb(mockTx)
    ),
    user: {
      findUnique: vi.fn(),
    },
  };
  return { sendMock, mockTx, mockPrisma };
});

vi.mock("resend", () => ({
  Resend: class MockResend {
    emails = {
      send: sendMock,
    };
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
  TX_OPTIONS: { maxWait: 10_000, timeout: 15_000 },
}));

import { AuthActor } from "@/lib/rbac";
import { requestPasswordReset } from "@/services/auth-service";
import { createUser, resendUserInvitation } from "@/services/user-service";

const ADMIN_ACTOR: AuthActor = {
  id: "admin_1",
  employeeId: "SYSTEM-ADMIN-0001",
  name: "System Admin",
  email: "admin@zyra-portal.example",
  role: UserRole.ADMIN,
  department: null,
  jobTitle: "Administrator",
  managerId: null,
  isActive: true,
};

describe("Transactional invite & password-reset consistency (mocked Prisma + Resend)", () => {
  const origAppUrl = process.env.APP_URL;
  const origEmailFrom = process.env.EMAIL_FROM;
  const origResendKey = process.env.RESEND_API_KEY;
  const origTestUseResend = process.env.ZYRA_TEST_USE_RESEND;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NODE_ENV", "production");
    process.env.ZYRA_TEST_USE_RESEND = "1";
    process.env.APP_URL = "https://zyra.onrender.com";
    process.env.EMAIL_FROM = "Zyra Workforce <noreply@zyra-portal.example>";
    process.env.RESEND_API_KEY = "re_mocked_key_123456";

    mockTx.user.findUnique.mockResolvedValue(null);
    mockTx.user.findFirst.mockResolvedValue({ id: "mgr_tech_1" });
    mockTx.user.findMany.mockResolvedValue([]);
    mockTx.user.updateMany.mockResolvedValue({ count: 0 });
    mockTx.passwordResetToken.create.mockResolvedValue({ id: "tok_inv_1" });
    mockTx.passwordResetToken.updateMany.mockResolvedValue({ count: 1 });
    mockTx.auditLog.create.mockResolvedValue({ id: "audit_1" });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    process.env.APP_URL = origAppUrl;
    process.env.EMAIL_FROM = origEmailFrom;
    process.env.RESEND_API_KEY = origResendKey;
    process.env.ZYRA_TEST_USE_RESEND = origTestUseResend;
  });

  test("createUser sends invitation to external employee and keeps active invite token on success", async () => {
    mockTx.user.create.mockResolvedValue({
      id: "emp_1",
      employeeId: "EXTERNAL-EMP-0001",
      name: "External Emp",
      email: "vikas@external-org.example",
      role: UserRole.EMPLOYEE,
      department: Department.TECHNICAL,
      jobTitle: "Software Engineer",
      managerId: "mgr_tech_1",
      isActive: true,
      passwordSetAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      manager: null,
      _count: { directReports: 0, assignedTasks: 0 },
      passwordResetTokens: [{ expiresAt: new Date(Date.now() + 3600_000) }],
    });

    sendMock.mockResolvedValueOnce({
      data: { id: "resend_emp_1" },
      error: null,
    });

    const result = await createUser(ADMIN_ACTOR, {
      name: "External Emp",
      email: "vikas@external-org.example",
      role: UserRole.EMPLOYEE,
      department: Department.TECHNICAL,
      jobTitle: "Software Engineer",
    });

    expect(result.invitationEmailSent).toBe(true);
    expect(result.invitationEmailError).toBeNull();
    expect(result.invitationEmailErrorCode).toBeNull();
    expect(result.user.passwordResetTokens).toHaveLength(1);
    expect(sendMock).toHaveBeenCalledTimes(1);

    const [payload] = sendMock.mock.calls[0] as [
      { to: string[]; from: string; text: string },
    ];
    expect(payload.to).toEqual(["vikas@external-org.example"]);
    expect(payload.from).toBe("Zyra Workforce <noreply@zyra-portal.example>");
    expect(payload.text).toContain("https://zyra.onrender.com/reset-password?token=");
    expect(payload.text).toContain("EXTERNAL-EMP-0001");
  });

  test("createUser invalidates unsent invite token and clears active invite indicator when Resend fails", async () => {
    mockTx.user.create.mockResolvedValue({
      id: "emp_2",
      employeeId: "FAILED-EMP-0001",
      name: "Failed Emp",
      email: "external@blocked.example",
      role: UserRole.EMPLOYEE,
      department: Department.TECHNICAL,
      jobTitle: "Engineer",
      managerId: "mgr_tech_1",
      isActive: true,
      passwordSetAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      manager: null,
      _count: { directReports: 0, assignedTasks: 0 },
      passwordResetTokens: [{ expiresAt: new Date(Date.now() + 3600_000) }],
    });

    sendMock.mockResolvedValueOnce({
      data: null,
      error: {
        name: "validation_error",
        message: "You can only send testing emails to your own email address.",
        statusCode: 403,
      },
    });

    const result = await createUser(ADMIN_ACTOR, {
      name: "Failed Emp",
      email: "external@blocked.example",
      role: UserRole.EMPLOYEE,
      department: Department.TECHNICAL,
      jobTitle: "Engineer",
    });

    expect(result.invitationEmailSent).toBe(false);
    expect(result.invitationEmailErrorCode).toBe("DOMAIN_NOT_VERIFIED");
    expect(result.invitationEmailError).toContain("resend.com/domains");
    expect(result.user.passwordResetTokens).toEqual([]);
    expect(mockTx.passwordResetToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "tok_inv_1", usedAt: null },
      })
    );
    expect(mockTx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "USER_INVITE_FAILED",
          targetId: "emp_2",
        }),
      })
    );
  });

  test("resendUserInvitation invalidates unsent token and rejects with 502 on Resend failure", async () => {
    mockTx.user.findUnique.mockResolvedValue({
      id: "emp_2",
      employeeId: "FAILED-EMP-0001",
      name: "Failed Emp",
      email: "external@blocked.example",
      role: UserRole.EMPLOYEE,
      department: Department.TECHNICAL,
      isActive: true,
      passwordSetAt: null,
    });
    mockTx.passwordResetToken.create.mockResolvedValue({ id: "tok_inv_2" });
    sendMock.mockRejectedValue(new Error("Network error"));

    await expect(
      resendUserInvitation(ADMIN_ACTOR, "emp_2")
    ).rejects.toMatchObject({
      statusCode: 502,
      code: "PROVIDER_ERROR",
    });

    expect(mockTx.passwordResetToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "tok_inv_2", usedAt: null },
      })
    );
  });

  test("requestPasswordReset invalidates unsent reset token when email delivery fails", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: "emp_3",
      name: "Reset Emp",
      email: "reset@external.example",
      isActive: true,
    });
    mockTx.passwordResetToken.create.mockResolvedValue({ id: "tok_rst_1" });
    sendMock.mockResolvedValueOnce({
      data: null,
      error: {
        name: "validation_error",
        message: "You can only send testing emails to your own email address.",
        statusCode: 403,
      },
    });

    const delivery = await requestPasswordReset(
      "reset@external.example",
      "198.51.100.9"
    );
    expect(delivery?.sent).toBe(false);
    expect(delivery?.errorCode).toBe("DOMAIN_NOT_VERIFIED");
    expect(mockTx.passwordResetToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "tok_rst_1", usedAt: null },
      })
    );
    expect(mockTx.passwordResetToken.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          purpose: TokenPurpose.PASSWORD_RESET,
        }),
      })
    );
  });
});
