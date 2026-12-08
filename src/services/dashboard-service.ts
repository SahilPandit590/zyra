import { Department, TaskStatus, UserRole } from "@prisma/client";
import {
  computeAttendancePresence,
  DEPARTMENT_LABELS,
  DEPARTMENTS,
  isManagerRole,
} from "@/lib/constants";
import { ForbiddenError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { AuthActor, requireAdmin, requireManager } from "@/lib/rbac";
import { calculateWorkDurationSeconds } from "./attendance-service";

export async function getAdminOverviewData(actor: AuthActor) {
  requireAdmin(actor);
  const now = new Date();

  const [
    users,
    tasks,
    recentAttendance,
    activeWorkSessions,
    recentTaskActivities,
    projectsCount,
  ] = await Promise.all([
    prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        department: true,
        isActive: true,
        attendanceSessions: {
          orderBy: { loginAt: "desc" },
          take: 1,
          select: { logoutAt: true, lastSeenAt: true },
        },
      },
    }),
    prisma.task.findMany({
      select: {
        id: true,
        status: true,
        priority: true,
        department: true,
        deadline: true,
      },
    }),
    prisma.attendanceSession.findMany({
      orderBy: { loginAt: "desc" },
      take: 10,
      include: {
        user: {
          select: { id: true, name: true, email: true, role: true, department: true },
        },
      },
    }),
    prisma.workSession.findMany({
      where: { endedAt: null },
      include: {
        user: {
          select: { id: true, name: true, department: true, jobTitle: true },
        },
        task: { select: { id: true, title: true } },
      },
      orderBy: { startedAt: "asc" },
    }),
    prisma.taskActivity.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
      include: {
        user: { select: { id: true, name: true, role: true } },
        task: { select: { id: true, title: true, department: true } },
      },
    }),
    prisma.project.count(),
  ]);

  const employees = users.filter((u) => u.role === UserRole.EMPLOYEE);
  const managers = users.filter((u) => isManagerRole(u.role));
  const activeEmployees = employees.filter((u) => u.isActive);

  const onlineUsersCount = users.filter((u) => {
    const latest = u.attendanceSessions[0];
    if (!latest) return false;
    const presence = computeAttendancePresence(
      latest.logoutAt,
      latest.lastSeenAt,
      now
    );
    return presence === "ONLINE" || presence === "RECENTLY_ACTIVE";
  }).length;

  const totalTasks = tasks.length;
  const todoTasks = tasks.filter((t) => t.status === TaskStatus.TODO).length;
  const inProgressTasks = tasks.filter(
    (t) => t.status === TaskStatus.IN_PROGRESS
  ).length;
  const blockedTasks = tasks.filter((t) => t.status === TaskStatus.BLOCKED).length;
  const completedTasks = tasks.filter(
    (t) => t.status === TaskStatus.COMPLETED
  ).length;
  const overdueTasks = tasks.filter(
    (t) => t.status !== TaskStatus.COMPLETED && t.deadline < now
  ).length;

  const departmentBreakdown = DEPARTMENTS.map((dept) => {
    const deptEmployees = employees.filter((e) => e.department === dept);
    const deptManager = managers.find((m) => m.department === dept && m.isActive);
    const deptTasks = tasks.filter((t) => t.department === dept);
    const deptCompleted = deptTasks.filter(
      (t) => t.status === TaskStatus.COMPLETED
    ).length;
    const deptOverdue = deptTasks.filter(
      (t) => t.status !== TaskStatus.COMPLETED && t.deadline < now
    ).length;

    return {
      department: dept,
      label: DEPARTMENT_LABELS[dept],
      managerName: deptManager?.name ?? "Unassigned",
      employeeCount: deptEmployees.length,
      activeEmployeeCount: deptEmployees.filter((e) => e.isActive).length,
      totalTasks: deptTasks.length,
      completedTasks: deptCompleted,
      overdueTasks: deptOverdue,
      completionRate:
        deptTasks.length === 0
          ? 0
          : Math.round((deptCompleted / deptTasks.length) * 100),
    };
  });

  return {
    metrics: {
      totalEmployees: employees.length,
      activeEmployees: activeEmployees.length,
      totalManagers: managers.filter((m) => m.isActive).length,
      onlineUsers: onlineUsersCount,
      activeWorkSessions: activeWorkSessions.length,
      totalTasks,
      pendingTasks: todoTasks + blockedTasks,
      inProgressTasks,
      completedTasks,
      overdueTasks,
      totalProjects: projectsCount,
    },
    departmentBreakdown,
    recentAttendance: recentAttendance.map((entry) => ({
      ...entry,
      presence: computeAttendancePresence(entry.logoutAt, entry.lastSeenAt, now),
    })),
    activeWorkSessions: activeWorkSessions.map((ws) => ({
      ...ws,
      durationSeconds: calculateWorkDurationSeconds(ws.startedAt, null, now),
    })),
    recentTaskActivities,
  };
}

export async function getManagerOverviewData(actor: AuthActor) {
  requireManager(actor);
  if (!actor.department) {
    throw new ForbiddenError("Manager account is missing a department.");
  }

  const department = actor.department;
  const now = new Date();

  const [employees, tasks, recentActivity, attendanceSessions, activeWorkSessions, projectsCount] =
    await Promise.all([
      prisma.user.findMany({
        where: { department, role: UserRole.EMPLOYEE },
        select: {
          id: true,
          name: true,
          email: true,
          jobTitle: true,
          isActive: true,
          attendanceSessions: {
            orderBy: { loginAt: "desc" },
            take: 1,
            select: { logoutAt: true, lastSeenAt: true, loginAt: true },
          },
        },
        orderBy: { name: "asc" },
      }),
      prisma.task.findMany({
        where: { department },
        include: {
          assignedTo: { select: { id: true, name: true } },
          project: { select: { id: true, name: true } },
        },
        orderBy: { deadline: "asc" },
      }),
      prisma.taskActivity.findMany({
        where: { task: { department } },
        orderBy: { createdAt: "desc" },
        take: 12,
        include: {
          user: { select: { id: true, name: true, role: true } },
          task: { select: { id: true, title: true } },
        },
      }),
      prisma.attendanceSession.findMany({
        where: { user: { department } },
        orderBy: { loginAt: "desc" },
        take: 10,
        include: {
          user: { select: { id: true, name: true, role: true } },
        },
      }),
      prisma.workSession.findMany({
        where: { endedAt: null, user: { department } },
        include: {
          user: { select: { id: true, name: true, jobTitle: true } },
          task: { select: { id: true, title: true } },
        },
      }),
      prisma.project.count({ where: { department } }),
    ]);

  const activeEmployees = employees.filter((e) => e.isActive);
  const onlineEmployees = activeEmployees.filter((e) => {
    const latest = e.attendanceSessions[0];
    if (!latest) return false;
    const p = computeAttendancePresence(latest.logoutAt, latest.lastSeenAt, now);
    return p === "ONLINE" || p === "RECENTLY_ACTIVE";
  });

  const pendingTasks = tasks.filter(
    (t) => t.status === TaskStatus.TODO || t.status === TaskStatus.BLOCKED
  ).length;
  const inProgressTasks = tasks.filter(
    (t) => t.status === TaskStatus.IN_PROGRESS
  ).length;
  const completedTasks = tasks.filter(
    (t) => t.status === TaskStatus.COMPLETED
  ).length;
  const overdueTasks = tasks.filter(
    (t) => t.status !== TaskStatus.COMPLETED && t.deadline < now
  ).length;

  return {
    department,
    departmentLabel: DEPARTMENT_LABELS[department],
    metrics: {
      employeeCount: employees.length,
      activeEmployeeCount: activeEmployees.length,
      onlineEmployeeCount: onlineEmployees.length,
      pendingTasks,
      inProgressTasks,
      completedTasks,
      overdueTasks,
      projectsCount,
      activeWorkSessionsCount: activeWorkSessions.length,
    },
    upcomingTasks: tasks
      .filter((t) => t.status !== TaskStatus.COMPLETED)
      .slice(0, 8),
    recentActivity,
    attendanceSummary: attendanceSessions.map((entry) => ({
      ...entry,
      presence: computeAttendancePresence(entry.logoutAt, entry.lastSeenAt, now),
    })),
    activeWorkSessions: activeWorkSessions.map((ws) => ({
      ...ws,
      durationSeconds: calculateWorkDurationSeconds(ws.startedAt, null, now),
    })),
  };
}

export async function getEmployeeOverviewData(actor: AuthActor) {
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [tasks, projects, activeWorkSession, recentWorkSessions, recentActivity, latestAttendance] =
    await Promise.all([
      prisma.task.findMany({
        where: { assignedToId: actor.id },
        include: {
          project: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true } },
        },
        orderBy: [{ deadline: "asc" }],
      }),
      prisma.project.findMany({
        where: {
          members: { some: { userId: actor.id } },
        },
        include: {
          tasks: { select: { id: true, status: true } },
        },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.workSession.findFirst({
        where: { userId: actor.id, endedAt: null },
        include: {
          task: { select: { id: true, title: true } },
        },
      }),
      prisma.workSession.findMany({
        where: {
          userId: actor.id,
          startedAt: { gte: sevenDaysAgo },
        },
        select: { startedAt: true, endedAt: true },
      }),
      prisma.taskActivity.findMany({
        where: { task: { assignedToId: actor.id } },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          user: { select: { id: true, name: true } },
          task: { select: { id: true, title: true } },
        },
      }),
      prisma.attendanceSession.findFirst({
        where: { userId: actor.id },
        orderBy: { loginAt: "desc" },
      }),
    ]);

  const pendingTasks = tasks.filter(
    (t) => t.status === TaskStatus.TODO || t.status === TaskStatus.BLOCKED
  );
  const inProgressTasks = tasks.filter(
    (t) => t.status === TaskStatus.IN_PROGRESS
  );
  const completedTasks = tasks.filter((t) => t.status === TaskStatus.COMPLETED);
  const upcomingDeadlines = tasks
    .filter((t) => t.status !== TaskStatus.COMPLETED)
    .slice(0, 6);

  const weeklySeconds = recentWorkSessions.reduce(
    (acc, s) => acc + calculateWorkDurationSeconds(s.startedAt, s.endedAt, now),
    0
  );

  return {
    metrics: {
      assignedTotal: tasks.length,
      pendingCount: pendingTasks.length,
      inProgressCount: inProgressTasks.length,
      completedCount: completedTasks.length,
      overdueCount: tasks.filter(
        (t) => t.status !== TaskStatus.COMPLETED && t.deadline < now
      ).length,
      weeklyWorkSeconds: weeklySeconds,
      projectCount: projects.length,
    },
    tasks,
    upcomingDeadlines,
    projects: projects.map((p) => {
      const total = p.tasks.length;
      const done = p.tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
      return {
        id: p.id,
        name: p.name,
        status: p.status,
        department: p.department,
        totalTasks: total,
        completedTasks: done,
        progressPercent: total === 0 ? 0 : Math.round((done / total) * 100),
      };
    }),
    activeWorkSession: activeWorkSession
      ? {
          ...activeWorkSession,
          durationSeconds: calculateWorkDurationSeconds(
            activeWorkSession.startedAt,
            null,
            now
          ),
        }
      : null,
    recentActivity,
    presence: latestAttendance
      ? computeAttendancePresence(
          latestAttendance.logoutAt,
          latestAttendance.lastSeenAt,
          now
        )
      : "OFFLINE",
  };
}

export async function getReportsData(
  actor: AuthActor,
  departmentFilter?: Department
) {
  requireManager(actor);

  if (isManagerRole(actor.role)) {
    if (!actor.department) {
      throw new ForbiddenError("Manager account is missing a department.");
    }
    if (departmentFilter && departmentFilter !== actor.department) {
      throw new ForbiddenError(
        "Managers cannot view reports for other departments."
      );
    }
  }

  const targetDepartments: Department[] =
    actor.role === UserRole.ADMIN
      ? departmentFilter
        ? [departmentFilter]
        : [...DEPARTMENTS]
      : [actor.department!];

  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [users, tasks, workSessions] = await Promise.all([
    prisma.user.findMany({
      where: { department: { in: targetDepartments }, role: UserRole.EMPLOYEE },
      select: {
        id: true,
        employeeId: true,
        name: true,
        email: true,
        department: true,
        jobTitle: true,
        isActive: true,
      },
    }),
    prisma.task.findMany({
      where: { department: { in: targetDepartments } },
      select: {
        id: true,
        status: true,
        priority: true,
        department: true,
        assignedToId: true,
        deadline: true,
      },
    }),
    prisma.workSession.findMany({
      where: {
        startedAt: { gte: thirtyDaysAgo },
        user: { department: { in: targetDepartments } },
      },
      select: {
        userId: true,
        startedAt: true,
        endedAt: true,
      },
    }),
  ]);

  const employeeStats = users.map((emp) => {
    const empTasks = tasks.filter((t) => t.assignedToId === emp.id);
    const completed = empTasks.filter(
      (t) => t.status === TaskStatus.COMPLETED
    ).length;
    const overdue = empTasks.filter(
      (t) => t.status !== TaskStatus.COMPLETED && t.deadline < now
    ).length;
    const workSeconds = workSessions
      .filter((ws) => ws.userId === emp.id)
      .reduce(
        (sum, ws) => sum + calculateWorkDurationSeconds(ws.startedAt, ws.endedAt, now),
        0
      );

    return {
      userId: emp.id,
      employeeId: emp.employeeId,
      name: emp.name,
      email: emp.email,
      department: emp.department!,
      jobTitle: emp.jobTitle,
      isActive: emp.isActive,
      totalTasks: empTasks.length,
      completedTasks: completed,
      overdueTasks: overdue,
      workHours30d: Number((workSeconds / 3600).toFixed(2)),
    };
  });

  const departmentSummaries = targetDepartments.map((dept) => {
    const deptTasks = tasks.filter((t) => t.department === dept);
    const deptCompleted = deptTasks.filter(
      (t) => t.status === TaskStatus.COMPLETED
    ).length;
    const deptOverdue = deptTasks.filter(
      (t) => t.status !== TaskStatus.COMPLETED && t.deadline < now
    ).length;
    const deptEmployees = employeeStats.filter((e) => e.department === dept);
    const totalHours = deptEmployees.reduce((sum, e) => sum + e.workHours30d, 0);

    return {
      department: dept,
      label: DEPARTMENT_LABELS[dept],
      employeeCount: deptEmployees.length,
      totalTasks: deptTasks.length,
      completedTasks: deptCompleted,
      overdueTasks: deptOverdue,
      completionRate:
        deptTasks.length === 0
          ? 0
          : Math.round((deptCompleted / deptTasks.length) * 100),
      totalWorkHours30d: Number(totalHours.toFixed(2)),
    };
  });

  return {
    departmentSummaries,
    employeeStats,
  };
}
