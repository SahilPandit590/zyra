import "dotenv/config";
import {
  Department,
  ProjectStatus,
  TaskActivityType,
  TaskCategory,
  TaskPriority,
  TaskStatus,
  TokenPurpose,
  UserRole,
} from "@prisma/client";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { seedInitialAdmin } from "../prisma/seed";
import { getSessionFromToken } from "../src/lib/auth";
import { prisma } from "../src/lib/prisma";
import { clearRateLimit } from "../src/lib/rate-limit";
import { AuthActor } from "../src/lib/rbac";
import { generateSecureToken, hashPassword, hashToken } from "../src/lib/security";
import {
  closeStaleExpiredAttendanceSessions,
  endWorkSession,
  exportAttendanceCsv,
  listAttendance,
  listWorkSessions,
  recordHeartbeat,
  startWorkSession,
} from "../src/services/attendance-service";
import {
  consumeResetOrInviteToken,
  loginWithPassword,
  logoutSession,
} from "../src/services/auth-service";
import {
  addProjectMember,
  createProject,
  getProjectById,
  listProjects,
} from "../src/services/project-service";
import {
  addTaskComment,
  createTask,
  getTaskById,
  listTasks,
  updateTask,
} from "../src/services/task-service";
import { createUser, updateUser } from "../src/services/user-service";

const RUN_TAG = `p35-${Date.now()}`;
const createdUserIds: string[] = [];
const createdProjectIds: string[] = [];
const createdTaskIds: string[] = [];

function email(prefix: string) {
  return `${prefix}-${RUN_TAG}@zyra-workflow-test.internal`;
}

describe("Phases 3–5 & 7 — Auth, Tasks, Projects, Attendance, Work Sessions & Recovery", () => {
  let adminActor: AuthActor;
  let techMgr: AuthActor;
  let hrMgr: AuthActor;
  let techEmp: AuthActor;
  let hrEmp: AuthActor;
  const empPassword = "WorkflowPass!2026";

  beforeAll(async () => {
    const leftover = await prisma.user.findMany({
      where: { email: { endsWith: "@zyra-workflow-test.internal" } },
      select: { id: true },
    });
    if (leftover.length > 0) {
      const ids = leftover.map((u) => u.id);
      await prisma.workSession.deleteMany({ where: { userId: { in: ids } } });
      await prisma.taskActivity.deleteMany({ where: { userId: { in: ids } } });
      await prisma.task.deleteMany({
        where: { OR: [{ assignedToId: { in: ids } }, { createdById: { in: ids } }] },
      });
      await prisma.projectMember.deleteMany({ where: { userId: { in: ids } } });
      await prisma.project.deleteMany({ where: { createdById: { in: ids } } });
      await prisma.auditLog.deleteMany({
        where: { OR: [{ actorId: { in: ids } }, { targetId: { in: ids } }] },
      });
      await prisma.session.deleteMany({ where: { userId: { in: ids } } });
      await prisma.attendanceSession.deleteMany({ where: { userId: { in: ids } } });
      await prisma.passwordResetToken.deleteMany({ where: { userId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }

    const seed = await seedInitialAdmin();
    adminActor = await prisma.user.findUniqueOrThrow({
      where: { id: seed.adminId },
      select: {
        id: true,
        employeeId: true,
        name: true,
        email: true,
        role: true,
        department: true,
        jobTitle: true,
        managerId: true,
        isActive: true,
      },
    });

    const tm = await createUser(adminActor, {
      name: "WF Tech Manager",
      email: email("tm"),
      role: UserRole.TECHNICAL_MANAGER,
      department: Department.TECHNICAL,
      jobTitle: "Tech Manager",
    });
    createdUserIds.push(tm.user.id);
    techMgr = tm.user as AuthActor;

    const hm = await createUser(adminActor, {
      name: "WF HR Manager",
      email: email("hm"),
      role: UserRole.HUMAN_RESOURCE_MANAGER,
      department: Department.HUMAN_RESOURCES,
      jobTitle: "HR Manager",
    });
    createdUserIds.push(hm.user.id);
    hrMgr = hm.user as AuthActor;

    const te = await createUser(adminActor, {
      name: "WF Tech Employee",
      email: email("te"),
      role: UserRole.EMPLOYEE,
      department: Department.TECHNICAL,
      jobTitle: "Backend Developer",
    });
    createdUserIds.push(te.user.id);
    techEmp = te.user as AuthActor;

    const he = await createUser(adminActor, {
      name: "WF HR Employee",
      email: email("he"),
      role: UserRole.EMPLOYEE,
      department: Department.HUMAN_RESOURCES,
      jobTitle: "HR Specialist",
    });
    createdUserIds.push(he.user.id);
    hrEmp = he.user as AuthActor;

    const passHash = await hashPassword(empPassword);
    await prisma.user.updateMany({
      where: { id: { in: [techEmp.id, hrEmp.id] } },
      data: { passwordHash: passHash, passwordSetAt: new Date() },
    });
  });

  afterAll(async () => {
    if (createdTaskIds.length > 0) {
      await prisma.workSession.deleteMany({
        where: { taskId: { in: createdTaskIds } },
      });
      await prisma.taskActivity.deleteMany({
        where: { taskId: { in: createdTaskIds } },
      });
      await prisma.task.deleteMany({
        where: { id: { in: createdTaskIds } },
      });
    }
    if (createdProjectIds.length > 0) {
      await prisma.projectMember.deleteMany({
        where: { projectId: { in: createdProjectIds } },
      });
      await prisma.project.deleteMany({
        where: { id: { in: createdProjectIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.workSession.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: createdUserIds } },
            { targetId: { in: createdUserIds } },
          ],
        },
      });
      await prisma.session.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.attendanceSession.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.passwordResetToken.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  test("Session login, concurrent sessions, duplicate attendance prevention, and logout duration", async () => {
    clearRateLimit(`login:account:${techEmp.email}`);
    clearRateLimit("login:ip:127.0.0.1");

    // 1. First login creates Session + linked AttendanceSession
    const login1 = await loginWithPassword({
      email: techEmp.email,
      password: empPassword,
      rememberMe: false,
      ipAddress: "127.0.0.1",
    });

    const ctx1 = await getSessionFromToken(login1.rawToken);
    expect(ctx1?.user.id).toBe(techEmp.id);

    const hb = await recordHeartbeat(techEmp.id);
    expect(hb.presence).toBe("ONLINE");

    const att = await listAttendance(techEmp, {});
    expect(att.presenceBoard[0]?.presence).toBe("ONLINE");
    expect(att.history.data[0]?.sessionId).toBe(ctx1?.sessionId);

    // 2. Concurrent second login must NOT create a duplicate open AttendanceSession
    const login2 = await loginWithPassword({
      email: techEmp.email,
      password: empPassword,
      rememberMe: false,
      ipAddress: "127.0.0.1",
    });
    const openSessionsAfterConcurrent = await prisma.attendanceSession.count({
      where: { userId: techEmp.id, logoutAt: null },
    });
    expect(openSessionsAfterConcurrent).toBe(1);

    // DB partial unique index prevents duplicate open attendance records directly
    await expect(
      prisma.attendanceSession.create({
        data: { userId: techEmp.id },
      })
    ).rejects.toThrow();

    // 3. Logging out session 1 keeps attendance open while session 2 is active
    await logoutSession(login1.rawToken, techEmp.id, "127.0.0.1");
    expect(await getSessionFromToken(login1.rawToken)).toBeNull();
    expect(await getSessionFromToken(login2.rawToken)).not.toBeNull();
    expect(
      await prisma.attendanceSession.count({
        where: { userId: techEmp.id, logoutAt: null },
      })
    ).toBe(1);

    // 4. Logging out final session closes AttendanceSession and calculates duration
    await logoutSession(login2.rawToken, techEmp.id, "127.0.0.1");
    expect(
      await prisma.attendanceSession.count({
        where: { userId: techEmp.id, logoutAt: null },
      })
    ).toBe(0);

    const closedAtt = await listAttendance(adminActor, {
      userId: techEmp.id,
      status: "CLOSED",
    });
    expect(closedAtt.history.data.length).toBeGreaterThanOrEqual(1);
    expect(closedAtt.history.data[0]?.logoutAt).not.toBeNull();
    expect(closedAtt.history.data[0]?.durationSeconds).toBeGreaterThanOrEqual(0);
  });

  test("Expired sessions, account deactivation, RBAC attendance filters, and CSV export", async () => {
    clearRateLimit(`login:account:${techEmp.email}`);
    clearRateLimit("login:ip:127.0.0.1");

    // 1. Expired session closes stale attendance record and is not shown active
    const expiredRaw = generateSecureToken(32);
    const expiredSess = await prisma.session.create({
      data: {
        userId: techEmp.id,
        tokenHash: hashToken(expiredRaw),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    await prisma.attendanceSession.create({
      data: {
        userId: techEmp.id,
        sessionId: expiredSess.id,
        loginAt: new Date(Date.now() - 120_000),
        lastSeenAt: new Date(Date.now() - 90_000),
      },
    });
    expect(await getSessionFromToken(expiredRaw)).toBeNull();
    expect(
      await prisma.attendanceSession.count({
        where: { userId: techEmp.id, logoutAt: null },
      })
    ).toBe(0);

    // 2. Account deactivation closes open attendance record
    const login3 = await loginWithPassword({
      email: techEmp.email,
      password: empPassword,
      rememberMe: false,
      ipAddress: "127.0.0.1",
    });
    expect(
      await prisma.attendanceSession.count({
        where: { userId: techEmp.id, logoutAt: null },
      })
    ).toBe(1);
    await updateUser(adminActor, techEmp.id, { isActive: false });
    await closeStaleExpiredAttendanceSessions();
    expect(
      await prisma.attendanceSession.count({
        where: { userId: techEmp.id, logoutAt: null },
      })
    ).toBe(0);
    expect(await getSessionFromToken(login3.rawToken)).toBeNull();
    await updateUser(adminActor, techEmp.id, { isActive: true });

    // 3. RBAC and CSV export
    await expect(
      listAttendance(hrMgr, { department: Department.TECHNICAL })
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      listAttendance(hrEmp, { userId: techEmp.id })
    ).rejects.toMatchObject({ statusCode: 403 });

    const csvResult = await exportAttendanceCsv(techMgr, { userId: techEmp.id });
    expect(csvResult.csv).toContain("Employee Name,Email,Role,Department");
    expect(csvResult.csv).toContain(techEmp.email);
  });

  test("Projects enforce department membership and visibility", async () => {
    const project = await createProject(techMgr, {
      name: "API Reliability Initiative",
      description: "Improve backend latency",
      status: ProjectStatus.ACTIVE,
      department: Department.TECHNICAL,
      memberIds: [techEmp.id],
    });
    createdProjectIds.push(project.id);

    // Cross-department member rejected
    await expect(
      addProjectMember(techMgr, project.id, hrEmp.id)
    ).rejects.toMatchObject({ statusCode: 400 });

    // HR manager cannot access Technical project
    await expect(getProjectById(hrMgr, project.id)).rejects.toMatchObject({
      statusCode: 403,
    });

    // Tech employee sees project they belong to; HR employee does not
    const techList = await listProjects(techEmp, {});
    expect(techList.data.some((p) => p.id === project.id)).toBe(true);
    const hrList = await listProjects(hrEmp, {});
    expect(hrList.data.some((p) => p.id === project.id)).toBe(false);
  });

  test("Tasks enforce assignment RBAC, protected fields, and TaskActivity history", async () => {
    const projectId = createdProjectIds[0]!;

    // Employee cannot create tasks
    await expect(
      createTask(techEmp, {
        title: "Unauthorized task",
        description: "Should fail",
        department: Department.TECHNICAL,
        category: TaskCategory.TECHNICAL,
        priority: TaskPriority.LOW,
        assignedToId: techEmp.id,
        deadline: new Date(Date.now() + 86_400_000),
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // Manager cannot assign cross-department employee
    await expect(
      createTask(techMgr, {
        title: "Cross dept task",
        description: "Should fail",
        department: Department.TECHNICAL,
        category: TaskCategory.TECHNICAL,
        priority: TaskPriority.MEDIUM,
        assignedToId: hrEmp.id,
        deadline: new Date(Date.now() + 86_400_000),
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // Manager creates valid task for own department employee
    const task = await createTask(techMgr, {
      title: "Implement rate limiter",
      description: "Protect login and reset routes",
      department: Department.TECHNICAL,
      category: TaskCategory.TECHNICAL,
      priority: TaskPriority.HIGH,
      assignedToId: techEmp.id,
      projectId,
      deadline: new Date(Date.now() + 86_400_000),
    });
    createdTaskIds.push(task.id);

    // Employee cannot change protected fields (priority, assignedToId, department)
    await expect(
      updateTask(techEmp, task.id, {
        status: TaskStatus.IN_PROGRESS,
        priority: TaskPriority.URGENT,
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // Employee can update status & add comment
    const updated = await updateTask(techEmp, task.id, {
      status: TaskStatus.IN_PROGRESS,
    });
    expect(updated.status).toBe(TaskStatus.IN_PROGRESS);

    await addTaskComment(techEmp, task.id, "Started implementing sliding window.");

    // Cross-department employee cannot view or comment
    await expect(getTaskById(hrEmp, task.id)).rejects.toMatchObject({
      statusCode: 403,
    });
    await expect(listTasks(hrMgr, { department: Department.TECHNICAL })).rejects.toMatchObject({
      statusCode: 403,
    });

    const detail = await getTaskById(techEmp, task.id);
    const activityTypes = detail.activities.map((a) => a.type);
    expect(activityTypes).toContain(TaskActivityType.CREATED);
    expect(activityTypes).toContain(TaskActivityType.STATUS_CHANGED);
    expect(activityTypes).toContain(TaskActivityType.COMMENT);
  });

  test("Work sessions prevent simultaneous active sessions and log task work", async () => {
    const taskId = createdTaskIds[0]!;

    const started = await startWorkSession(techEmp, {
      taskId,
      notes: "Deep work sprint",
    });
    expect(started.taskId).toBe(taskId);

    // Second simultaneous active work session rejected
    await expect(
      startWorkSession(techEmp, { notes: "Duplicate session" })
    ).rejects.toMatchObject({ statusCode: 409 });

    const ended = await endWorkSession(techEmp, { notes: "Completed first milestone" });
    expect(ended.endedAt).not.toBeNull();
    expect(ended.durationSeconds).toBeGreaterThanOrEqual(0);

    const history = await listWorkSessions(techEmp, {});
    expect(history.activeSession).toBeNull();
    expect(history.data.length).toBeGreaterThanOrEqual(1);
  });

  test("Password reset token is single-use and respects expiration", async () => {
    const rawToken = generateSecureToken(32);
    const tokenHash = hashToken(rawToken);
    await prisma.passwordResetToken.create({
      data: {
        userId: hrEmp.id,
        tokenHash,
        purpose: TokenPurpose.PASSWORD_RESET,
        expiresAt: new Date(Date.now() + 30 * 60_000),
      },
    });

    const newPass = "NewStrongPass!2026";
    await consumeResetOrInviteToken(rawToken, newPass);

    // Second use fails
    await expect(
      consumeResetOrInviteToken(rawToken, "AnotherPass!2026")
    ).rejects.toMatchObject({ statusCode: 400 });

    // Expired token fails
    const expiredToken = generateSecureToken(32);
    await prisma.passwordResetToken.create({
      data: {
        userId: hrEmp.id,
        tokenHash: hashToken(expiredToken),
        purpose: TokenPurpose.PASSWORD_RESET,
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    await expect(
      consumeResetOrInviteToken(expiredToken, "AnotherPass!2026")
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
