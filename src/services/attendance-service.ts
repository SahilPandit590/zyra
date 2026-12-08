import { Department, Prisma, TaskActivityType, UserRole } from "@prisma/client";
import {
  AttendancePresenceStatus,
  computeAttendancePresence,
  DEPARTMENT_LABELS,
  formatDurationSeconds,
  formatTimestampInOrgTimezone,
  getOrgTimezone,
  isManagerRole,
  ROLE_LABELS,
} from "@/lib/constants";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { prisma, TX_OPTIONS } from "@/lib/prisma";
import { AuthActor, canAccessTask } from "@/lib/rbac";

export async function recordHeartbeat(actorId: string) {
  const now = new Date();

  const updated = await prisma.attendanceSession.updateMany({
    where: { userId: actorId, logoutAt: null },
    data: { lastSeenAt: now },
  });

  if (updated.count === 0) {
    const activeSession = await prisma.session.findFirst({
      where: { userId: actorId, expiresAt: { gt: now } },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });

    await prisma.attendanceSession.create({
      data: {
        userId: actorId,
        sessionId: activeSession?.id ?? null,
        loginAt: now,
        lastSeenAt: now,
      },
    });
  }

  return {
    presence: "ONLINE" as AttendancePresenceStatus,
    lastSeenAt: now.toISOString(),
  };
}

export function calculateSessionDurationSeconds(
  startedAt: Date,
  endedAt: Date | null,
  now: Date = new Date()
): number {
  const end = endedAt ?? now;
  return Math.max(0, Math.floor((end.getTime() - startedAt.getTime()) / 1000));
}

export const calculateWorkDurationSeconds = calculateSessionDurationSeconds;

/**
 * Closes any open AttendanceSession whose user is deactivated or no longer has
 * any valid non-expired authentication session.
 */
export async function closeStaleExpiredAttendanceSessions(
  now: Date = new Date()
): Promise<number> {
  const staleOpen = await prisma.attendanceSession.findMany({
    where: {
      logoutAt: null,
      OR: [
        { user: { isActive: false } },
        {
          user: {
            sessions: {
              none: {
                expiresAt: { gt: now },
              },
            },
          },
        },
      ],
    },
    select: {
      id: true,
      userId: true,
      loginAt: true,
      lastSeenAt: true,
      user: {
        select: {
          sessions: {
            orderBy: { expiresAt: "desc" },
            take: 1,
            select: { expiresAt: true },
          },
        },
      },
    },
  });

  if (staleOpen.length === 0) {
    return 0;
  }

  let closed = 0;
  await prisma.$transaction(async (tx) => {
    for (const record of staleOpen) {
      const latestExpiry = record.user.sessions[0]?.expiresAt ?? null;
      let closeTime =
        latestExpiry && latestExpiry <= now && latestExpiry >= record.loginAt
          ? latestExpiry
          : record.lastSeenAt >= record.loginAt
            ? record.lastSeenAt
            : now;

      if (closeTime > now) {
        closeTime = now;
      }

      const res = await tx.attendanceSession.updateMany({
        where: { id: record.id, logoutAt: null },
        data: { logoutAt: closeTime },
      });
      closed += res.count;
    }
  }, TX_OPTIONS);

  return closed;
}

export type AttendanceStatusFilter =
  | "ACTIVE"
  | "CLOSED"
  | "ONLINE"
  | "RECENTLY_ACTIVE"
  | "OFFLINE";

export interface ListAttendanceQuery {
  department?: Department;
  userId?: string;
  search?: string;
  from?: string;
  to?: string;
  status?: AttendanceStatusFilter;
  page?: number;
  pageSize?: number;
}

function buildAttendanceScopeAndFilters(
  actor: AuthActor,
  query: ListAttendanceQuery,
  now: Date
): {
  userWhere: Prisma.UserWhereInput;
  sessionWhere: Prisma.AttendanceSessionWhereInput;
} {
  if (isManagerRole(actor.role)) {
    if (!actor.department) {
      throw new ForbiddenError("Manager account is missing a department.");
    }
    if (query.department && query.department !== actor.department) {
      throw new ForbiddenError(
        "Managers cannot access attendance records from other departments."
      );
    }
  } else if (actor.role === UserRole.EMPLOYEE) {
    if (query.department && query.department !== actor.department) {
      throw new ForbiddenError(
        "Employees cannot access other departments' attendance."
      );
    }
    if (query.userId && query.userId !== actor.id) {
      throw new ForbiddenError("Employees can only view their own attendance.");
    }
  }

  const userWhere: Prisma.UserWhereInput = {
    ...(actor.role === UserRole.ADMIN
      ? {
          ...(query.department ? { department: query.department } : {}),
          ...(query.userId ? { id: query.userId } : {}),
        }
      : isManagerRole(actor.role)
        ? {
            department: actor.department!,
            ...(query.userId ? { id: query.userId } : {}),
          }
        : {
            id: actor.id,
          }),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { email: { contains: query.search, mode: "insensitive" } },
            { employeeId: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  let loginAtFilter: Prisma.DateTimeFilter | undefined;
  if (query.from || query.to) {
    loginAtFilter = {};
    if (query.from) {
      const fromDate = new Date(`${query.from}T00:00:00.000Z`);
      if (!Number.isNaN(fromDate.getTime())) {
        loginAtFilter.gte = fromDate;
      }
    }
    if (query.to) {
      const toDate = new Date(`${query.to}T23:59:59.999Z`);
      if (!Number.isNaN(toDate.getTime())) {
        loginAtFilter.lte = toDate;
      }
    }
  }

  let statusFilter: Prisma.AttendanceSessionWhereInput = {};
  if (query.status === "ACTIVE") {
    statusFilter = { logoutAt: null };
  } else if (query.status === "CLOSED") {
    statusFilter = { logoutAt: { not: null } };
  } else if (query.status === "ONLINE") {
    const onlineCutoff = new Date(
      now.getTime() -
        (Number.parseInt(
          process.env.ATTENDANCE_ONLINE_THRESHOLD_MINUTES ?? "2",
          10
        ) || 2) *
          60_000
    );
    statusFilter = { logoutAt: null, lastSeenAt: { gte: onlineCutoff } };
  } else if (query.status === "RECENTLY_ACTIVE") {
    const onlineMinutes =
      Number.parseInt(
        process.env.ATTENDANCE_ONLINE_THRESHOLD_MINUTES ?? "2",
        10
      ) || 2;
    const recentMinutes = Math.max(
      onlineMinutes + 1,
      Number.parseInt(
        process.env.ATTENDANCE_RECENT_THRESHOLD_MINUTES ?? "15",
        10
      ) || 15
    );
    const onlineCutoff = new Date(now.getTime() - onlineMinutes * 60_000);
    const recentCutoff = new Date(now.getTime() - recentMinutes * 60_000);
    statusFilter = {
      logoutAt: null,
      lastSeenAt: { lt: onlineCutoff, gte: recentCutoff },
    };
  } else if (query.status === "OFFLINE") {
    const recentMinutes =
      Number.parseInt(
        process.env.ATTENDANCE_RECENT_THRESHOLD_MINUTES ?? "15",
        10
      ) || 15;
    const recentCutoff = new Date(now.getTime() - recentMinutes * 60_000);
    statusFilter = {
      OR: [{ logoutAt: { not: null } }, { lastSeenAt: { lt: recentCutoff } }],
    };
  }

  const sessionWhere: Prisma.AttendanceSessionWhereInput = {
    user: userWhere,
    ...(loginAtFilter ? { loginAt: loginAtFilter } : {}),
    ...statusFilter,
  };

  return { userWhere, sessionWhere };
}

export async function listAttendance(
  actor: AuthActor,
  query: ListAttendanceQuery
) {
  const now = new Date();
  await closeStaleExpiredAttendanceSessions(now);

  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
  const skip = (page - 1) * pageSize;

  const { userWhere, sessionWhere } = buildAttendanceScopeAndFilters(
    actor,
    query,
    now
  );

  const [usersWithLatest, sessions, totalSessions] = await Promise.all([
    prisma.user.findMany({
      where: { ...userWhere, isActive: true },
      select: {
        id: true,
        employeeId: true,
        name: true,
        email: true,
        role: true,
        department: true,
        jobTitle: true,
        attendanceSessions: {
          orderBy: { loginAt: "desc" },
          take: 1,
          select: {
            id: true,
            sessionId: true,
            loginAt: true,
            logoutAt: true,
            lastSeenAt: true,
          },
        },
        workSessions: {
          where: { endedAt: null },
          take: 1,
          select: {
            id: true,
            startedAt: true,
            task: { select: { id: true, title: true } },
          },
        },
      },
      orderBy: [{ department: "asc" }, { name: "asc" }],
    }),
    prisma.attendanceSession.findMany({
      where: sessionWhere,
      include: {
        user: {
          select: {
            id: true,
            employeeId: true,
            name: true,
            email: true,
            role: true,
            department: true,
            isActive: true,
          },
        },
      },
      orderBy: { loginAt: "desc" },
      skip,
      take: pageSize,
    }),
    prisma.attendanceSession.count({ where: sessionWhere }),
  ]);

  const presenceBoard = usersWithLatest.map((u) => {
    const latest = u.attendanceSessions[0] ?? null;
    const presence = latest
      ? computeAttendancePresence(latest.logoutAt, latest.lastSeenAt, now)
      : ("OFFLINE" as AttendancePresenceStatus);

    return {
      userId: u.id,
      employeeId: u.employeeId,
      name: u.name,
      email: u.email,
      role: u.role,
      department: u.department,
      jobTitle: u.jobTitle,
      presence,
      lastLoginAt: latest?.loginAt ?? null,
      lastSeenAt: latest?.lastSeenAt ?? null,
      activeWorkSession: u.workSessions[0] ?? null,
    };
  });

  const history = sessions.map((s) => ({
    id: s.id,
    userId: s.userId,
    sessionId: s.sessionId,
    user: s.user,
    loginAt: s.loginAt,
    logoutAt: s.logoutAt,
    lastSeenAt: s.lastSeenAt,
    durationSeconds: calculateSessionDurationSeconds(s.loginAt, s.logoutAt, now),
    isOpen: s.logoutAt === null,
    presence: computeAttendancePresence(s.logoutAt, s.lastSeenAt, now),
  }));

  return {
    orgTimezone: getOrgTimezone(),
    presenceBoard,
    history: {
      data: history,
      meta: {
        total: totalSessions,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(totalSessions / pageSize)),
      },
    },
  };
}

function escapeCsvCell(value: string): string {
  const sanitized = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(sanitized)) {
    return `"${sanitized.replaceAll('"', '""')}"`;
  }
  return sanitized;
}

export async function exportAttendanceCsv(
  actor: AuthActor,
  query: ListAttendanceQuery
): Promise<{ filename: string; csv: string }> {
  const now = new Date();
  await closeStaleExpiredAttendanceSessions(now);

  const { sessionWhere } = buildAttendanceScopeAndFilters(actor, query, now);
  const orgTimezone = getOrgTimezone();

  const rows = await prisma.attendanceSession.findMany({
    where: sessionWhere,
    include: {
      user: {
        select: {
          employeeId: true,
          name: true,
          email: true,
          role: true,
          department: true,
          isActive: true,
        },
      },
    },
    orderBy: { loginAt: "desc" },
    take: 5000,
  });

  const header = [
    "Employee ID",
    "Employee Name",
    "Email",
    "Role",
    "Department",
    "Account Status",
    `Login (${orgTimezone})`,
    `Logout (${orgTimezone})`,
    "Login UTC",
    "Logout UTC",
    "Duration",
    "Session State",
    "Presence",
  ];

  const lines = [header.map(escapeCsvCell).join(",")];

  for (const row of rows) {
    const durationSeconds = calculateSessionDurationSeconds(
      row.loginAt,
      row.logoutAt,
      now
    );
    const presence = computeAttendancePresence(row.logoutAt, row.lastSeenAt, now);

    const cells = [
      row.user.employeeId ?? "—",
      row.user.name,
      row.user.email,
      ROLE_LABELS[row.user.role],
      row.user.department ? DEPARTMENT_LABELS[row.user.department] : "Organization",
      row.user.isActive ? "Active" : "Inactive",
      formatTimestampInOrgTimezone(row.loginAt, orgTimezone),
      row.logoutAt
        ? formatTimestampInOrgTimezone(row.logoutAt, orgTimezone)
        : "Active session",
      row.loginAt.toISOString(),
      row.logoutAt ? row.logoutAt.toISOString() : "",
      formatDurationSeconds(durationSeconds),
      row.logoutAt ? "Closed" : "Open",
      presence,
    ];
    lines.push(cells.map(escapeCsvCell).join(","));
  }

  const dateStamp = now.toISOString().slice(0, 10);
  return {
    filename: `zyra-login-logout-history-${dateStamp}.csv`,
    csv: lines.join("\r\n"),
  };
}

export async function startWorkSession(
  actor: AuthActor,
  input: {
    taskId?: string | null;
    notes?: string | null;
  }
) {
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const active = await tx.workSession.findFirst({
      where: { userId: actor.id, endedAt: null },
      select: { id: true },
    });

    if (active) {
      throw new ConflictError(
        "You already have an active work session. End it before starting a new one."
      );
    }

    if (input.taskId) {
      const task = await tx.task.findUnique({
        where: { id: input.taskId },
        select: {
          id: true,
          title: true,
          department: true,
          assignedToId: true,
          createdById: true,
        },
      });
      if (!task) {
        throw new NotFoundError("Selected task was not found.");
      }
      if (!canAccessTask(actor, task)) {
        throw new ForbiddenError(
          "You cannot start a work session on a task you do not have access to."
        );
      }
    }

    const session = await tx.workSession.create({
      data: {
        userId: actor.id,
        taskId: input.taskId ?? null,
        startedAt: now,
        notes: input.notes?.trim() || null,
      },
      include: {
        task: { select: { id: true, title: true, status: true } },
      },
    });

    if (input.taskId) {
      await tx.taskActivity.create({
        data: {
          taskId: input.taskId,
          userId: actor.id,
          type: TaskActivityType.WORK_STARTED,
          message: input.notes?.trim()
            ? `Work session started: ${input.notes.trim()}`
            : "Work session started.",
        },
      });
    }

    await tx.attendanceSession.updateMany({
      where: { userId: actor.id, logoutAt: null },
      data: { lastSeenAt: now },
    });

    return session;
  }, TX_OPTIONS);
}

export async function endWorkSession(
  actor: AuthActor,
  input: { notes?: string | null }
) {
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const active = await tx.workSession.findFirst({
      where: { userId: actor.id, endedAt: null },
      select: { id: true, taskId: true, startedAt: true, notes: true },
    });

    if (!active) {
      throw new AppError(
        "No active work session found.",
        400,
        "NO_ACTIVE_WORK_SESSION"
      );
    }

    const mergedNotes =
      input.notes !== undefined
        ? input.notes?.trim() || null
        : active.notes;

    const updated = await tx.workSession.update({
      where: { id: active.id },
      data: {
        endedAt: now,
        notes: mergedNotes,
      },
      include: {
        task: { select: { id: true, title: true, status: true } },
      },
    });

    const durationSeconds = calculateSessionDurationSeconds(
      updated.startedAt,
      updated.endedAt,
      now
    );

    if (updated.taskId) {
      const minutes = Math.round(durationSeconds / 60);
      await tx.taskActivity.create({
        data: {
          taskId: updated.taskId,
          userId: actor.id,
          type: TaskActivityType.WORK_STOPPED,
          message: `Work session ended (${minutes} min recorded).`,
        },
      });
    }

    await tx.attendanceSession.updateMany({
      where: { userId: actor.id, logoutAt: null },
      data: { lastSeenAt: now },
    });

    return {
      ...updated,
      durationSeconds,
    };
  }, TX_OPTIONS);
}

export interface ListWorkSessionsQuery {
  department?: Department;
  userId?: string;
  activeOnly?: boolean;
  page?: number;
  pageSize?: number;
}

export async function listWorkSessions(
  actor: AuthActor,
  query: ListWorkSessionsQuery
) {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
  const skip = (page - 1) * pageSize;

  if (isManagerRole(actor.role)) {
    if (!actor.department) {
      throw new ForbiddenError("Manager account is missing a department.");
    }
    if (query.department && query.department !== actor.department) {
      throw new ForbiddenError(
        "Managers cannot access work sessions from other departments."
      );
    }
  } else if (actor.role === UserRole.EMPLOYEE) {
    if (query.department && query.department !== actor.department) {
      throw new ForbiddenError(
        "Employees cannot access other departments' work sessions."
      );
    }
    if (query.userId && query.userId !== actor.id) {
      throw new ForbiddenError(
        "Employees can only view their own work sessions."
      );
    }
  }

  const userFilter: Prisma.UserWhereInput =
    actor.role === UserRole.ADMIN
      ? {
          ...(query.department ? { department: query.department } : {}),
          ...(query.userId ? { id: query.userId } : {}),
        }
      : isManagerRole(actor.role)
        ? {
            department: actor.department!,
            ...(query.userId ? { id: query.userId } : {}),
          }
        : {
            id: actor.id,
          };

  const where: Prisma.WorkSessionWhereInput = {
    user: userFilter,
    ...(query.activeOnly ? { endedAt: null } : {}),
  };

  const now = new Date();

  const [rows, total, activeSession, allForTotals] = await Promise.all([
    prisma.workSession.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            employeeId: true,
            name: true,
            email: true,
            role: true,
            department: true,
          },
        },
        task: {
          select: { id: true, title: true, status: true, priority: true },
        },
      },
      orderBy: { startedAt: "desc" },
      skip,
      take: pageSize,
    }),
    prisma.workSession.count({ where }),
    prisma.workSession.findFirst({
      where: { userId: actor.id, endedAt: null },
      include: {
        task: { select: { id: true, title: true, status: true } },
      },
    }),
    prisma.workSession.findMany({
      where: {
        user: userFilter,
        startedAt: {
          gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
        },
      },
      select: { startedAt: true, endedAt: true },
    }),
  ]);

  const totalSeconds30d = allForTotals.reduce(
    (sum, item) =>
      sum + calculateSessionDurationSeconds(item.startedAt, item.endedAt, now),
    0
  );

  return {
    orgTimezone: getOrgTimezone(),
    data: rows.map((row) => ({
      ...row,
      durationSeconds: calculateSessionDurationSeconds(
        row.startedAt,
        row.endedAt,
        now
      ),
    })),
    activeSession: activeSession
      ? {
          ...activeSession,
          durationSeconds: calculateSessionDurationSeconds(
            activeSession.startedAt,
            null,
            now
          ),
        }
      : null,
    summary: {
      totalSeconds30d,
    },
    meta: {
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}
