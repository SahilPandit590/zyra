import { TokenPurpose } from "@prisma/client";
import { writeAuditLog } from "@/lib/audit";
import {
  createSessionAndAttendance,
  invalidateSessionAndAttendance,
} from "@/lib/auth";
import { getDashboardPathForRole } from "@/lib/constants";
import { EmailDeliveryResult, sendPasswordResetEmail } from "@/lib/email";
import {
  AppError,
  ForbiddenError,
  RateLimitError,
  UnauthorizedError,
} from "@/lib/errors";
import { prisma, TX_OPTIONS } from "@/lib/prisma";
import { checkRateLimit, clearRateLimit } from "@/lib/rate-limit";
import {
  generateSecureToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "@/lib/security";

const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const RESET_MAX_ATTEMPTS = 5;
const RESET_WINDOW_MS = 15 * 60 * 1000;

export async function loginWithPassword(params: {
  email?: string;
  employeeId?: string;
  password: string;
  rememberMe: boolean;
  ipAddress: string;
}) {
  const email = params.email?.trim().toLowerCase() || undefined;
  const employeeId = params.employeeId?.trim().toUpperCase() || undefined;
  const accountIdentifier = email ?? employeeId ?? "";

  if (!accountIdentifier) {
    throw new UnauthorizedError("Work email or Employee ID is required.");
  }

  const ipKey = `login:ip:${params.ipAddress}`;
  const accountKey = `login:account:${accountIdentifier}`;

  const ipRate = checkRateLimit(ipKey, LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_MS);
  if (!ipRate.allowed) {
    throw new RateLimitError(ipRate.retryAfterSeconds);
  }
  const accountRate = checkRateLimit(
    accountKey,
    LOGIN_MAX_ATTEMPTS,
    LOGIN_WINDOW_MS
  );
  if (!accountRate.allowed) {
    throw new RateLimitError(accountRate.retryAfterSeconds);
  }

  const user = await prisma.user.findUnique({
    where: email ? { email } : { employeeId: employeeId! },
    select: {
      id: true,
      employeeId: true,
      name: true,
      email: true,
      passwordHash: true,
      passwordSetAt: true,
      role: true,
      department: true,
      jobTitle: true,
      managerId: true,
      isActive: true,
    },
  });

  if (!user) {
    throw new UnauthorizedError("Invalid credentials.");
  }

  if (email && employeeId && user.employeeId?.toUpperCase() !== employeeId) {
    throw new UnauthorizedError("Invalid credentials.");
  }

  if (user.passwordSetAt === null) {
    throw new ForbiddenError(
      "Your account setup is incomplete. Use your onboarding invitation link to set a password."
    );
  }

  const passwordValid = await verifyPassword(params.password, user.passwordHash);
  if (!passwordValid) {
    throw new UnauthorizedError("Invalid credentials.");
  }

  if (!user.isActive) {
    throw new ForbiddenError(
      "Your account has been deactivated. Contact an administrator."
    );
  }

  clearRateLimit(accountKey);

  const { rawToken, expiresAt } = await createSessionAndAttendance(
    user.id,
    params.rememberMe
  );

  await writeAuditLog({
    actorId: user.id,
    action: "USER_LOGIN",
    targetType: "USER",
    targetId: user.id,
    metadata: { rememberMe: params.rememberMe },
    ipAddress: params.ipAddress,
  });

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      department: user.department,
      jobTitle: user.jobTitle,
      managerId: user.managerId,
      isActive: user.isActive,
    },
    rawToken,
    expiresAt,
    redirectTo: getDashboardPathForRole(user.role),
  };
}

export async function logoutSession(
  rawToken: string | undefined,
  actorId: string | undefined,
  ipAddress?: string | null
): Promise<void> {
  await invalidateSessionAndAttendance(rawToken);
  if (actorId) {
    await writeAuditLog({
      actorId,
      action: "USER_LOGOUT",
      targetType: "USER",
      targetId: actorId,
      ipAddress,
    }).catch(() => {});
  }
}

export async function requestPasswordReset(
  emailInput: string,
  ipAddress: string,
  requestOrigin?: string | null
): Promise<EmailDeliveryResult | null> {
  const email = emailInput.trim().toLowerCase();

  const ipRate = checkRateLimit(
    `reset:ip:${ipAddress}`,
    RESET_MAX_ATTEMPTS,
    RESET_WINDOW_MS
  );
  if (!ipRate.allowed) {
    throw new RateLimitError(ipRate.retryAfterSeconds);
  }

  const emailRate = checkRateLimit(
    `reset:email:${email}`,
    RESET_MAX_ATTEMPTS,
    RESET_WINDOW_MS
  );
  if (!emailRate.allowed) {
    throw new RateLimitError(emailRate.retryAfterSeconds);
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
    },
  });

  if (!user || !user.isActive) {
    return null;
  }

  const rawResetToken = generateSecureToken(32);
  const tokenHash = hashToken(rawResetToken);
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  const now = new Date();

  const tokenRecord = await prisma.$transaction(async (tx) => {
    // Invalidate previous unused password reset tokens for this user
    await tx.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        purpose: TokenPurpose.PASSWORD_RESET,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    const created = await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        purpose: TokenPurpose.PASSWORD_RESET,
        expiresAt,
      },
      select: { id: true },
    });

    await writeAuditLog(
      {
        actorId: user.id,
        action: "PASSWORD_RESET_REQUESTED",
        targetType: "USER",
        targetId: user.id,
        ipAddress,
      },
      tx
    );

    return created;
  }, TX_OPTIONS);

  const delivery = await sendPasswordResetEmail({
    recipientEmail: user.email,
    recipientName: user.name,
    resetToken: rawResetToken,
    tokenRecordId: tokenRecord.id,
    requestOrigin,
  });

  if (!delivery.sent && delivery.errorCode !== "TEST_MODE") {
    // Do not leave an unused reset token active if the email was never delivered.
    await prisma
      .$transaction(async (tx) => {
        await tx.passwordResetToken.updateMany({
          where: { id: tokenRecord.id, usedAt: null },
          data: { usedAt: new Date() },
        });
        await writeAuditLog(
          {
            actorId: user.id,
            action: "PASSWORD_RESET_EMAIL_FAILED",
            targetType: "USER",
            targetId: user.id,
            metadata: { errorCode: delivery.errorCode ?? "PROVIDER_ERROR" },
            ipAddress,
          },
          tx
        );
      }, TX_OPTIONS)
      .catch(() => {});
  }

  return delivery;
}

export async function consumeResetOrInviteToken(
  rawToken: string,
  newPassword: string,
  ipAddress?: string | null
): Promise<{ email: string }> {
  if (ipAddress) {
    const consumeRate = checkRateLimit(
      `consume-reset:ip:${ipAddress}`,
      10,
      RESET_WINDOW_MS
    );
    if (!consumeRate.allowed) {
      throw new RateLimitError(consumeRate.retryAfterSeconds);
    }
  }

  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const newPasswordHash = await hashPassword(newPassword);

  return prisma.$transaction(async (tx) => {
    const tokenRecord = await tx.passwordResetToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            isActive: true,
          },
        },
      },
    });

    if (!tokenRecord || tokenRecord.usedAt !== null) {
      throw new AppError(
        "This password link is invalid or has already been used.",
        400,
        "INVALID_TOKEN"
      );
    }

    if (tokenRecord.expiresAt <= now) {
      throw new AppError(
        "This password link has expired. Request a new one.",
        400,
        "EXPIRED_TOKEN"
      );
    }

    if (!tokenRecord.user.isActive) {
      throw new ForbiddenError("This account has been deactivated.");
    }

    // Enforce single-use atomically inside the transaction
    const marked = await tx.passwordResetToken.updateMany({
      where: {
        id: tokenRecord.id,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    if (marked.count === 0) {
      throw new AppError(
        "This password link has already been used.",
        400,
        "INVALID_TOKEN"
      );
    }

    // Invalidate all other unused reset/invite tokens for this user
    await tx.passwordResetToken.updateMany({
      where: {
        userId: tokenRecord.userId,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    await tx.user.update({
      where: { id: tokenRecord.userId },
      data: {
        passwordHash: newPasswordHash,
        passwordSetAt: now,
      },
    });

    // Revoke existing sessions on password change
    await tx.session.deleteMany({
      where: { userId: tokenRecord.userId },
    });

    await writeAuditLog(
      {
        actorId: tokenRecord.userId,
        action:
          tokenRecord.purpose === TokenPurpose.ACCOUNT_INVITE
            ? "ACCOUNT_ACTIVATED"
            : "PASSWORD_RESET_COMPLETED",
        targetType: "USER",
        targetId: tokenRecord.userId,
        ipAddress,
      },
      tx
    );

    return { email: tokenRecord.user.email };
  }, TX_OPTIONS);
}
