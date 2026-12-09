import { Department, Prisma, TokenPurpose, UserRole } from "@prisma/client";
import { writeAuditLog } from "@/lib/audit";
import {
  DEPARTMENT_LABELS,
  DEPARTMENTS,
  getDepartmentForManagerRole,
  getManagerRoleForDepartment,
  isManagerRole,
  ROLE_LABELS,
  validateRoleDepartmentCombination,
} from "@/lib/constants";
import {
  formatEmailDeliveryErrorMessage,
  sendAccountInvitationEmail,
} from "@/lib/email";
import {
  computeNextEmployeeId,
  normalizeEmployeeIdPrefix,
} from "@/lib/employee-id";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { prisma, TX_OPTIONS } from "@/lib/prisma";
import { AuthActor, requireAdmin, requireDepartmentAccess, requireManager } from "@/lib/rbac";
import { generateSecureToken, hashPassword, hashToken } from "@/lib/security";

export const SAFE_USER_SELECT = {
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
  createdAt: true,
  updatedAt: true,
  manager: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      department: true,
    },
  },
  _count: {
    select: {
      directReports: true,
      assignedTasks: true,
    },
  },
  passwordResetTokens: {
    where: {
      purpose: "ACCOUNT_INVITE" as const,
      usedAt: null,
    },
    orderBy: { createdAt: "desc" as const },
    take: 1,
    select: {
      expiresAt: true,
    },
  },
} satisfies Prisma.UserSelect;

export type SafeUserRecord = Prisma.UserGetPayload<{
  select: typeof SAFE_USER_SELECT;
}>;

async function allocateUniqueEmployeeId(
  tx: Prisma.TransactionClient,
  fullName: string
): Promise<string> {
  const prefix = normalizeEmployeeIdPrefix(fullName);
  // Serialize ID generation per normalized prefix across concurrent transactions.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${prefix}))`;

  const existingWithPrefix = await tx.user.findMany({
    where: {
      employeeId: {
        startsWith: `${prefix}-`,
      },
    },
    select: {
      employeeId: true,
    },
  });

  return computeNextEmployeeId(
    fullName,
    existingWithPrefix.map((row) => row.employeeId)
  );
}

export interface ListUsersQuery {
  department?: Department;
  role?: UserRole;
  isActive?: boolean;
  search?: string;
  page?: number;
  pageSize?: number;
}

export async function listUsers(actor: AuthActor, query: ListUsersQuery) {
  requireManager(actor);

  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
  const skip = (page - 1) * pageSize;

  if (actor.role !== UserRole.ADMIN) {
    if (!actor.department) {
      throw new ForbiddenError("Manager account is missing a department.");
    }
    if (query.department && query.department !== actor.department) {
      throw new ForbiddenError(
        "Managers cannot access employees from other departments."
      );
    }
  }

  const effectiveDepartment =
    actor.role === UserRole.ADMIN ? query.department : actor.department ?? undefined;

  const where: Prisma.UserWhereInput = {
    ...(effectiveDepartment ? { department: effectiveDepartment } : {}),
    ...(query.role ? { role: query.role } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { email: { contains: query.search, mode: "insensitive" } },
            { employeeId: { contains: query.search, mode: "insensitive" } },
            { jobTitle: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      select: SAFE_USER_SELECT,
      orderBy: [{ role: "asc" }, { name: "asc" }],
      skip,
      take: pageSize,
    }),
    prisma.user.count({ where }),
  ]);

  return {
    data: users,
    meta: {
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export async function getUserById(
  actor: AuthActor,
  targetUserId: string
): Promise<SafeUserRecord> {
  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: SAFE_USER_SELECT,
  });

  if (!user) {
    throw new NotFoundError("User not found.");
  }

  if (actor.role === UserRole.ADMIN) {
    return user;
  }

  if (isManagerRole(actor.role)) {
    if (!user.department || user.department !== actor.department) {
      throw new ForbiddenError(
        "Managers cannot access users outside their own department."
      );
    }
    return user;
  }

  if (actor.id !== user.id) {
    throw new ForbiddenError("You can only view your own profile.");
  }

  return user;
}

export interface CreateUserInput {
  name: string;
  email: string;
  role: UserRole;
  department?: Department | null;
  jobTitle: string;
  managerId?: string | null;
}

async function resolveAndValidateEmployeeManager(
  tx: Prisma.TransactionClient,
  department: Department,
  requestedManagerId: string | null | undefined
): Promise<string> {
  const expectedManagerRole = getManagerRoleForDepartment(department);

  if (requestedManagerId) {
    const manager = await tx.user.findUnique({
      where: { id: requestedManagerId },
      select: {
        id: true,
        role: true,
        department: true,
        isActive: true,
      },
    });

    if (!manager) {
      throw new NotFoundError("Assigned manager was not found.");
    }
    if (!manager.isActive) {
      throw new AppError(
        "Assigned manager account is inactive.",
        400,
        "INACTIVE_MANAGER"
      );
    }
    if (
      manager.role !== expectedManagerRole ||
      manager.department !== department
    ) {
      throw new AppError(
        `Employees in ${DEPARTMENT_LABELS[department]} must report to an active ${ROLE_LABELS[expectedManagerRole]}.`,
        400,
        "INVALID_MANAGER_ASSIGNMENT"
      );
    }
    return manager.id;
  }

  const departmentManager = await tx.user.findFirst({
    where: {
      role: expectedManagerRole,
      department,
      isActive: true,
    },
    select: { id: true },
  });

  if (!departmentManager) {
    throw new AppError(
      `No active manager is assigned to ${DEPARTMENT_LABELS[department]}. Create the department manager first.`,
      400,
      "NO_ACTIVE_DEPARTMENT_MANAGER"
    );
  }

  return departmentManager.id;
}

export async function createUser(
  actor: AuthActor,
  input: CreateUserInput,
  ipAddress?: string | null,
  requestOrigin?: string | null
) {
  requireAdmin(actor);

  if (input.role === UserRole.ADMIN) {
    throw new ForbiddenError(
      "Additional ADMIN accounts cannot be created through user management."
    );
  }

  const department = input.department ?? null;
  const combo = validateRoleDepartmentCombination(input.role, department);
  if (!combo.valid) {
    throw new AppError(combo.reason, 400, "INVALID_ROLE_DEPARTMENT");
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const placeholderHash = await hashPassword(generateSecureToken(32));
  const rawInviteToken = generateSecureToken(32);
  const inviteTokenHash = hashToken(rawInviteToken);
  const inviteExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

  const { createdUser, tokenId } = await prisma.$transaction(
    async (tx) => {
    const existingEmail = await tx.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existingEmail) {
      throw new ConflictError("An account with this email already exists.");
    }

    let resolvedManagerId: string | null = null;

    if (isManagerRole(input.role)) {
      const targetDepartment = getDepartmentForManagerRole(input.role);
      const existingActiveManager = await tx.user.findFirst({
        where: {
          department: targetDepartment,
          role: input.role,
          isActive: true,
        },
        select: { id: true },
      });

      if (existingActiveManager) {
        throw new ConflictError(
          `An active manager already exists for ${DEPARTMENT_LABELS[targetDepartment]}.`
        );
      }

      if (input.managerId && input.managerId !== actor.id) {
        const managerCandidate = await tx.user.findUnique({
          where: { id: input.managerId },
          select: { id: true, role: true, isActive: true },
        });
        if (
          !managerCandidate ||
          !managerCandidate.isActive ||
          managerCandidate.role !== UserRole.ADMIN
        ) {
          throw new AppError(
            "Department managers can only report to an active ADMIN.",
            400,
            "INVALID_MANAGER_ASSIGNMENT"
          );
        }
        resolvedManagerId = managerCandidate.id;
      } else {
        resolvedManagerId = actor.id;
      }
    } else if (input.role === UserRole.EMPLOYEE && department) {
      resolvedManagerId = await resolveAndValidateEmployeeManager(
        tx,
        department,
        input.managerId
      );
    }

    const allocatedEmployeeId = await allocateUniqueEmployeeId(tx, input.name);

    const user = await tx.user.create({
      data: {
        employeeId: allocatedEmployeeId,
        name: input.name.trim(),
        email: normalizedEmail,
        passwordHash: placeholderHash,
        passwordSetAt: null,
        role: input.role,
        department,
        jobTitle: input.jobTitle.trim(),
        managerId: resolvedManagerId,
        isActive: true,
      },
      select: SAFE_USER_SELECT,
    });

    // Attach any unassigned active employees in this department when a manager is created.
    if (isManagerRole(user.role) && user.department) {
      await tx.user.updateMany({
        where: {
          role: UserRole.EMPLOYEE,
          department: user.department,
          managerId: null,
        },
        data: {
          managerId: user.id,
        },
      });
    }

    const tokenRecord = await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: inviteTokenHash,
        purpose: TokenPurpose.ACCOUNT_INVITE,
        expiresAt: inviteExpiresAt,
      },
      select: { id: true },
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        action: "USER_CREATED",
        targetType: "USER",
        targetId: user.id,
        metadata: {
          employeeId: user.employeeId,
          email: user.email,
          role: user.role,
          department: user.department,
          managerId: user.managerId,
        },
        ipAddress,
      },
      tx
    );

    return { createdUser: user, tokenId: tokenRecord.id };
  }, TX_OPTIONS);

  let invitationEmailSent = false;
  let invitationEmailError: string | null = null;
  let invitationEmailErrorCode: string | null = null;
  let returnedUser = createdUser;

  const emailResult = await sendAccountInvitationEmail({
    recipientEmail: createdUser.email,
    recipientName: createdUser.name,
    employeeId: createdUser.employeeId,
    roleLabel: ROLE_LABELS[createdUser.role],
    departmentLabel: createdUser.department
      ? DEPARTMENT_LABELS[createdUser.department]
      : "Organization",
    inviteToken: rawInviteToken,
    tokenRecordId: tokenId,
    requestOrigin,
  });

  if (emailResult.sent) {
    invitationEmailSent = true;
  } else if (emailResult.errorCode !== "TEST_MODE") {
    invitationEmailErrorCode = emailResult.errorCode ?? "PROVIDER_ERROR";
    invitationEmailError = formatEmailDeliveryErrorMessage(
      emailResult.errorCode
    );

    // Prevent leaving an active, undelivered invitation token in the database.
    await prisma
      .$transaction(async (tx) => {
        await tx.passwordResetToken.updateMany({
          where: { id: tokenId, usedAt: null },
          data: { usedAt: new Date() },
        });
        await writeAuditLog(
          {
            actorId: actor.id,
            action: "USER_INVITE_FAILED",
            targetType: "USER",
            targetId: createdUser.id,
            metadata: { errorCode: invitationEmailErrorCode },
            ipAddress,
          },
          tx
        );
      }, TX_OPTIONS)
      .catch(() => {});

    returnedUser = {
      ...createdUser,
      passwordResetTokens: [],
    };
  }

  return {
    user: returnedUser,
    invitationEmailSent,
    invitationEmailError,
    invitationEmailErrorCode,
  };
}

export interface UpdateUserInput {
  name?: string;
  jobTitle?: string;
  role?: UserRole;
  department?: Department | null;
  managerId?: string | null;
  isActive?: boolean;
  replacementManagerId?: string | null;
}

export async function updateUser(
  actor: AuthActor,
  targetUserId: string,
  input: UpdateUserInput,
  ipAddress?: string | null
): Promise<SafeUserRecord> {
  requireAdmin(actor);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { id: targetUserId },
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

    if (!existing) {
      throw new NotFoundError("User not found.");
    }

    const nextRole = input.role ?? existing.role;
    const nextDepartment =
      input.department !== undefined ? input.department : existing.department;
    const nextIsActive =
      input.isActive !== undefined ? input.isActive : existing.isActive;

    if (existing.id === actor.id && nextIsActive === false) {
      throw new AppError(
        "You cannot deactivate your own administrator account.",
        400,
        "CANNOT_SELF_DEACTIVATE"
      );
    }

    if (
      existing.id === actor.id &&
      input.role !== undefined &&
      input.role !== UserRole.ADMIN
    ) {
      throw new AppError(
        "You cannot remove your own ADMIN role.",
        400,
        "CANNOT_SELF_DEMOTE"
      );
    }

    if (
      existing.role !== UserRole.ADMIN &&
      input.role === UserRole.ADMIN
    ) {
      throw new ForbiddenError(
        "Promoting users to ADMIN is not permitted via API."
      );
    }

    const combo = validateRoleDepartmentCombination(nextRole, nextDepartment);
    if (!combo.valid) {
      throw new AppError(combo.reason, 400, "INVALID_ROLE_DEPARTMENT");
    }

    let nextManagerId =
      input.managerId !== undefined ? input.managerId : existing.managerId;

    // Enforce one active manager per department when activating or switching into a manager role
    if (isManagerRole(nextRole) && nextIsActive) {
      const managerDepartment = getDepartmentForManagerRole(nextRole);
      const conflictingManager = await tx.user.findFirst({
        where: {
          id: { not: existing.id },
          role: nextRole,
          department: managerDepartment,
          isActive: true,
        },
        select: { id: true },
      });

      if (conflictingManager) {
        throw new ConflictError(
          `An active manager already exists for ${DEPARTMENT_LABELS[managerDepartment]}.`
        );
      }

      if (nextManagerId === existing.id) {
        throw new AppError(
          "A user cannot be assigned as their own manager.",
          400,
          "INVALID_MANAGER_ASSIGNMENT"
        );
      }

      if (nextManagerId) {
        const mgr = await tx.user.findUnique({
          where: { id: nextManagerId },
          select: { id: true, role: true, isActive: true },
        });
        if (!mgr || !mgr.isActive || mgr.role !== UserRole.ADMIN) {
          throw new AppError(
            "Department managers can only report to an active ADMIN.",
            400,
            "INVALID_MANAGER_ASSIGNMENT"
          );
        }
      } else {
        nextManagerId = actor.id;
      }
    }

    // Employee hierarchy consistency when role/department/manager/status changes
    if (nextRole === UserRole.EMPLOYEE && nextDepartment) {
      const departmentChanged = nextDepartment !== existing.department;
      const roleChanged = nextRole !== existing.role;
      const reactivating = !existing.isActive && nextIsActive;
      const managerProvided = input.managerId !== undefined;

      if (nextIsActive && (departmentChanged || roleChanged || reactivating || managerProvided)) {
        const requestedMgr =
          managerProvided
            ? input.managerId
            : departmentChanged || roleChanged
              ? null
              : existing.managerId;
        nextManagerId = await resolveAndValidateEmployeeManager(
          tx,
          nextDepartment,
          requestedMgr
        );
      }
    }

    if (nextRole === UserRole.ADMIN) {
      nextManagerId = null;
    }

    const deactivatingManager =
      isManagerRole(existing.role) &&
      existing.isActive &&
      (!nextIsActive || nextRole !== existing.role || nextDepartment !== existing.department);

    if (deactivatingManager) {
      let replacementId: string | null = null;

      if (input.replacementManagerId) {
        if (input.replacementManagerId === existing.id) {
          throw new AppError(
            "Replacement manager cannot be the same user.",
            400,
            "INVALID_MANAGER_ASSIGNMENT"
          );
        }
        const replacement = await tx.user.findUnique({
          where: { id: input.replacementManagerId },
          select: { id: true, role: true, department: true, isActive: true },
        });
        if (
          !replacement ||
          !replacement.isActive ||
          !isManagerRole(replacement.role) ||
          replacement.department !== existing.department
        ) {
          throw new AppError(
            "Replacement manager must be an active manager in the same department.",
            400,
            "INVALID_MANAGER_ASSIGNMENT"
          );
        }
        replacementId = replacement.id;
      }

      const affectedReports = await tx.user.updateMany({
        where: { managerId: existing.id },
        data: { managerId: replacementId },
      });

      if (affectedReports.count > 0) {
        await writeAuditLog(
          {
            actorId: actor.id,
            action: replacementId
              ? "MANAGER_REPORTS_REASSIGNED"
              : "MANAGER_REPORTS_UNLINKED",
            targetType: "USER",
            targetId: existing.id,
            metadata: {
              affectedCount: affectedReports.count,
              replacementManagerId: replacementId,
            },
            ipAddress,
          },
          tx
        );
      }
    }

    // Preserve existing employeeId (immutable even if name changes);
    // only allocate if an account somehow lacks an Employee ID.
    const nextEmployeeId =
      existing.employeeId ??
      (await allocateUniqueEmployeeId(tx, input.name ?? existing.name));

    const updated = await tx.user.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.jobTitle !== undefined
          ? { jobTitle: input.jobTitle.trim() }
          : {}),
        ...(existing.employeeId === null && nextEmployeeId !== null
          ? { employeeId: nextEmployeeId }
          : {}),
        role: nextRole,
        department: nextDepartment,
        managerId: nextManagerId,
        isActive: nextIsActive,
      },
      select: SAFE_USER_SELECT,
    });

    // Attach unassigned employees when a manager becomes active in a department
    if (
      isManagerRole(updated.role) &&
      updated.isActive &&
      updated.department &&
      (!existing.isActive ||
        existing.role !== updated.role ||
        existing.department !== updated.department)
    ) {
      await tx.user.updateMany({
        where: {
          role: UserRole.EMPLOYEE,
          department: updated.department,
          managerId: null,
        },
        data: {
          managerId: updated.id,
        },
      });
    }

    // Terminate sessions & active attendance/work on deactivation
    if (existing.isActive && !updated.isActive) {
      const now = new Date();
      await tx.session.deleteMany({ where: { userId: updated.id } });
      await tx.attendanceSession.updateMany({
        where: { userId: updated.id, logoutAt: null },
        data: { logoutAt: now },
      });
      await tx.workSession.updateMany({
        where: { userId: updated.id, endedAt: null },
        data: { endedAt: now },
      });
    }

    if (existing.role !== updated.role) {
      await writeAuditLog(
        {
          actorId: actor.id,
          action: "USER_ROLE_CHANGED",
          targetType: "USER",
          targetId: updated.id,
          metadata: { from: existing.role, to: updated.role },
          ipAddress,
        },
        tx
      );
    }

    if (existing.department !== updated.department) {
      await writeAuditLog(
        {
          actorId: actor.id,
          action: "USER_DEPARTMENT_CHANGED",
          targetType: "USER",
          targetId: updated.id,
          metadata: { from: existing.department, to: updated.department },
          ipAddress,
        },
        tx
      );
    }

    if (existing.managerId !== updated.managerId) {
      await writeAuditLog(
        {
          actorId: actor.id,
          action: "USER_MANAGER_CHANGED",
          targetType: "USER",
          targetId: updated.id,
          metadata: { from: existing.managerId, to: updated.managerId },
          ipAddress,
        },
        tx
      );
    }

    if (existing.isActive !== updated.isActive) {
      await writeAuditLog(
        {
          actorId: actor.id,
          action: updated.isActive ? "USER_REACTIVATED" : "USER_DEACTIVATED",
          targetType: "USER",
          targetId: updated.id,
          metadata: { isActive: updated.isActive },
          ipAddress,
        },
        tx
      );
    }

    if (
      (input.name !== undefined && input.name.trim() !== existing.name) ||
      (input.jobTitle !== undefined && input.jobTitle.trim() !== existing.jobTitle)
    ) {
      await writeAuditLog(
        {
          actorId: actor.id,
          action: "USER_UPDATED",
          targetType: "USER",
          targetId: updated.id,
          metadata: {
            name: updated.name,
            jobTitle: updated.jobTitle,
          },
          ipAddress,
        },
        tx
      );
    }

    return updated;
  }, TX_OPTIONS);
}

export async function listDepartmentsSummary(actor: AuthActor) {
  requireManager(actor);

  const departmentsToInspect: Department[] =
    actor.role === UserRole.ADMIN
      ? [...DEPARTMENTS]
      : actor.department
        ? [actor.department]
        : [];

  if (departmentsToInspect.length === 0) {
    requireDepartmentAccess(actor, Department.TECHNICAL);
  }

  const [users, taskCounts, projectCounts] = await Promise.all([
    prisma.user.findMany({
      where: { department: { in: departmentsToInspect } },
      select: {
        id: true,
        employeeId: true,
        name: true,
        email: true,
        role: true,
        department: true,
        jobTitle: true,
        isActive: true,
      },
    }),
    prisma.task.groupBy({
      by: ["department", "status"],
      where: { department: { in: departmentsToInspect } },
      _count: { _all: true },
    }),
    prisma.project.groupBy({
      by: ["department"],
      where: { department: { in: departmentsToInspect } },
      _count: { _all: true },
    }),
  ]);

  return departmentsToInspect.map((department) => {
    const deptUsers = users.filter((u) => u.department === department);
    const manager =
      deptUsers.find((u) => isManagerRole(u.role) && u.isActive) ?? null;
    const activeEmployees = deptUsers.filter(
      (u) => u.role === UserRole.EMPLOYEE && u.isActive
    ).length;
    const inactiveEmployees = deptUsers.filter(
      (u) => u.role === UserRole.EMPLOYEE && !u.isActive
    ).length;

    const deptTasks = taskCounts.filter((t) => t.department === department);
    const totalTasks = deptTasks.reduce((acc, row) => acc + row._count._all, 0);
    const completedTasks =
      deptTasks.find((t) => t.status === "COMPLETED")?._count._all ?? 0;

    const projects =
      projectCounts.find((p) => p.department === department)?._count._all ?? 0;

    return {
      department,
      label: DEPARTMENT_LABELS[department],
      manager,
      activeEmployees,
      inactiveEmployees,
      totalTasks,
      completedTasks,
      projectCount: projects,
    };
  });
}

export async function resendUserInvitation(
  actor: AuthActor,
  targetUserId: string,
  ipAddress?: string | null,
  requestOrigin?: string | null
) {
  requireAdmin(actor);

  const rawInviteToken = generateSecureToken(32);
  const inviteTokenHash = hashToken(rawInviteToken);
  const inviteExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
  const now = new Date();

  const { user, tokenId } = await prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        employeeId: true,
        name: true,
        email: true,
        role: true,
        department: true,
        isActive: true,
        passwordSetAt: true,
      },
    });

    if (!existing) {
      throw new NotFoundError("User not found.");
    }

    if (!existing.isActive) {
      throw new AppError(
        "Cannot send an invitation to a deactivated account. Reactivate the account first.",
        400,
        "USER_INACTIVE"
      );
    }

    if (existing.passwordSetAt !== null) {
      throw new AppError(
        "This account has already set a password and completed onboarding.",
        400,
        "INVITE_ALREADY_ACCEPTED"
      );
    }

    await tx.passwordResetToken.updateMany({
      where: {
        userId: existing.id,
        purpose: TokenPurpose.ACCOUNT_INVITE,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    const tokenRecord = await tx.passwordResetToken.create({
      data: {
        userId: existing.id,
        tokenHash: inviteTokenHash,
        purpose: TokenPurpose.ACCOUNT_INVITE,
        expiresAt: inviteExpiresAt,
      },
      select: { id: true },
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        action: "USER_INVITE_RESENT",
        targetType: "USER",
        targetId: existing.id,
        metadata: {
          email: existing.email,
          role: existing.role,
          department: existing.department,
        },
        ipAddress,
      },
      tx
    );

    return { user: existing, tokenId: tokenRecord.id };
  }, TX_OPTIONS);

  const emailResult = await sendAccountInvitationEmail({
    recipientEmail: user.email,
    recipientName: user.name,
    employeeId: user.employeeId,
    roleLabel: ROLE_LABELS[user.role],
    departmentLabel: user.department
      ? DEPARTMENT_LABELS[user.department]
      : "Organization",
    inviteToken: rawInviteToken,
    tokenRecordId: tokenId,
    requestOrigin,
  });

  if (!emailResult.sent && emailResult.errorCode !== "TEST_MODE") {
    await prisma
      .$transaction(async (tx) => {
        await tx.passwordResetToken.updateMany({
          where: { id: tokenId, usedAt: null },
          data: { usedAt: new Date() },
        });
        await writeAuditLog(
          {
            actorId: actor.id,
            action: "USER_INVITE_FAILED",
            targetType: "USER",
            targetId: user.id,
            metadata: { errorCode: emailResult.errorCode ?? "PROVIDER_ERROR" },
            ipAddress,
          },
          tx
        );
      }, TX_OPTIONS)
      .catch(() => {});

    throw new AppError(
      formatEmailDeliveryErrorMessage(emailResult.errorCode),
      502,
      emailResult.errorCode ?? "EMAIL_DELIVERY_FAILED"
    );
  }

  return {
    userId: user.id,
    email: user.email,
    sent: emailResult.sent,
    emailId: emailResult.emailId,
  };
}
