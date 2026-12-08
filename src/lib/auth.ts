import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import {
  getDashboardPathForRole,
  getSessionDurationMs,
  isManagerRole,
  SESSION_COOKIE_NAME,
} from "./constants";
import { UnauthorizedError } from "./errors";
import { prisma, TX_OPTIONS } from "./prisma";
import { AuthActor } from "./rbac";
import { generateSecureToken, hashToken } from "./security";

export interface AuthenticatedContext {
  user: AuthActor;
  sessionId: string;
}

const AUTH_USER_SELECT = {
  id: true,
  employeeId: true,
  name: true,
  email: true,
  role: true,
  department: true,
  jobTitle: true,
  managerId: true,
  isActive: true,
  passwordSetAt: true,
} as const;

export async function getSessionFromToken(
  rawToken: string | undefined
): Promise<AuthenticatedContext | null> {
  if (!rawToken) {
    return null;
  }

  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      expiresAt: true,
      user: {
        select: AUTH_USER_SELECT,
      },
    },
  });

  if (!session) {
    return null;
  }

  if (
    session.expiresAt <= now ||
    !session.user.isActive ||
    session.user.passwordSetAt === null
  ) {
    await prisma
      .$transaction(async (tx) => {
        await tx.session.deleteMany({ where: { id: session.id } });

        const remainingActiveSessions = await tx.session.findMany({
          where: {
            userId: session.userId,
            expiresAt: { gt: now },
          },
          orderBy: { createdAt: "desc" },
          select: { id: true },
        });

        if (remainingActiveSessions.length === 0 || !session.user.isActive) {
          const closeAt =
            session.expiresAt <= now ? session.expiresAt : now;
          const openAttendance = await tx.attendanceSession.findFirst({
            where: { userId: session.userId, logoutAt: null },
            select: { id: true, loginAt: true, lastSeenAt: true },
          });
          if (openAttendance) {
            const safeLogoutAt =
              closeAt >= openAttendance.loginAt
                ? closeAt
                : openAttendance.lastSeenAt >= openAttendance.loginAt
                  ? openAttendance.lastSeenAt
                  : now;
            await tx.attendanceSession.update({
              where: { id: openAttendance.id },
              data: { logoutAt: safeLogoutAt },
            });
          }
        } else {
          await tx.attendanceSession.updateMany({
            where: {
              userId: session.userId,
              logoutAt: null,
              OR: [{ sessionId: session.id }, { sessionId: null }],
            },
            data: { sessionId: remainingActiveSessions[0]!.id },
          });
        }
      }, TX_OPTIONS)
      .catch(() => {});
    return null;
  }

  const { passwordSetAt: _ignored, ...actor } = session.user;
  void _ignored;

  return {
    user: actor,
    sessionId: session.id,
  };
}

export async function getCurrentAuth(): Promise<AuthenticatedContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getSessionFromToken(token);
}

/**
 * Throws UnauthorizedError for API Route Handlers when unauthenticated or inactive.
 */
export async function requireAuth(): Promise<AuthenticatedContext> {
  const auth = await getCurrentAuth();
  if (!auth) {
    throw new UnauthorizedError("Authentication required.");
  }
  return auth;
}

/**
 * Server Component page guard: redirects to /login if unauthenticated,
 * or to the user's own role workspace if visiting another role's area.
 */
export async function requirePageAuth(
  allowedRoles?: readonly UserRole[]
): Promise<AuthActor> {
  const auth = await getCurrentAuth();
  if (!auth) {
    redirect("/login");
  }
  if (allowedRoles && !allowedRoles.includes(auth.user.role)) {
    redirect(getDashboardPathForRole(auth.user.role));
  }
  return auth.user;
}

export async function requireAdminPageAuth(): Promise<AuthActor> {
  return requirePageAuth([UserRole.ADMIN]);
}

export async function requireManagerPageAuth(): Promise<AuthActor> {
  const user = await requirePageAuth();
  if (!isManagerRole(user.role)) {
    redirect(getDashboardPathForRole(user.role));
  }
  return user;
}

export async function requireEmployeePageAuth(): Promise<AuthActor> {
  return requirePageAuth([UserRole.EMPLOYEE]);
}

export async function createSessionAndAttendance(
  userId: string,
  rememberMe: boolean
): Promise<{ rawToken: string; expiresAt: Date; sessionId: string }> {
  const rawToken = generateSecureToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + getSessionDurationMs(rememberMe));
  const now = new Date();

  const createdSession = await prisma.$transaction(async (tx) => {
    // Serialize concurrent logins for the same user so open-attendance checks cannot race
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

    // Purge expired sessions for this user first so concurrent-session checks are accurate
    await tx.session.deleteMany({
      where: { userId, expiresAt: { lte: now } },
    });

    const activeConcurrentCount = await tx.session.count({
      where: { userId, expiresAt: { gt: now } },
    });

    const session = await tx.session.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
      select: { id: true },
    });

    const existingOpenAttendance = await tx.attendanceSession.findFirst({
      where: { userId, logoutAt: null },
      select: { id: true, loginAt: true, lastSeenAt: true, sessionId: true },
    });

    if (existingOpenAttendance) {
      if (activeConcurrentCount > 0) {
        // Keep the single active open attendance record for concurrent browser logins
        await tx.attendanceSession.update({
          where: { id: existingOpenAttendance.id },
          data: {
            lastSeenAt: now,
            ...(existingOpenAttendance.sessionId === null
              ? { sessionId: session.id }
              : {}),
          },
        });
        return session;
      }

      // Close stale unclosed attendance record from an expired session before creating a new one
      const staleLogout =
        existingOpenAttendance.lastSeenAt >= existingOpenAttendance.loginAt
          ? existingOpenAttendance.lastSeenAt
          : now;
      await tx.attendanceSession.update({
        where: { id: existingOpenAttendance.id },
        data: { logoutAt: staleLogout },
      });
    }

    await tx.attendanceSession.create({
      data: {
        userId,
        sessionId: session.id,
        loginAt: now,
        lastSeenAt: now,
      },
    });

    return session;
  }, TX_OPTIONS);

  return { rawToken, expiresAt, sessionId: createdSession.id };
}

export async function invalidateSessionAndAttendance(
  rawToken: string | undefined
): Promise<void> {
  if (!rawToken) {
    return;
  }

  const tokenHash = hashToken(rawToken);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    const existing = await tx.session.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true },
    });

    if (!existing) {
      return;
    }

    await tx.session.delete({ where: { id: existing.id } });

    const remainingSessions = await tx.session.findMany({
      where: {
        userId: existing.userId,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });

    if (remainingSessions.length === 0) {
      await tx.attendanceSession.updateMany({
        where: {
          userId: existing.userId,
          logoutAt: null,
        },
        data: {
          logoutAt: now,
        },
      });
    } else {
      await tx.attendanceSession.updateMany({
        where: {
          userId: existing.userId,
          logoutAt: null,
          OR: [{ sessionId: existing.id }, { sessionId: null }],
        },
        data: {
          sessionId: remainingSessions[0]!.id,
        },
      });
    }
  }, TX_OPTIONS);
}

export function shouldUseSecureCookies(request?: {
  headers: { get(name: string): string | null };
}): boolean {
  const override = process.env.SESSION_COOKIE_SECURE?.trim().toLowerCase();
  if (override === "true") return true;
  if (override === "false") return false;

  const forwardedProto = request?.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto) {
    return forwardedProto === "https";
  }

  const configuredUrl =
    process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configuredUrl) {
    return configuredUrl.startsWith("https://");
  }

  return process.env.NODE_ENV === "production";
}

export function buildSessionCookieOptions(
  expiresAt: Date,
  request?: { headers: { get(name: string): string | null } }
) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    secure: shouldUseSecureCookies(request),
    sameSite: "lax" as const,
    path: "/",
    expires: expiresAt,
  };
}

export function buildClearSessionCookieOptions(request?: {
  headers: { get(name: string): string | null };
}) {
  return {
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    secure: shouldUseSecureCookies(request),
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
}
