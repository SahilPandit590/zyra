import { Department, Prisma, ProjectStatus, UserRole } from "@prisma/client";
import { writeAuditLog } from "@/lib/audit";
import { isManagerRole } from "@/lib/constants";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { prisma, TX_OPTIONS } from "@/lib/prisma";
import {
  AuthActor,
  canAccessProject,
  canManageProject,
  requireManager,
} from "@/lib/rbac";

export interface ListProjectsQuery {
  department?: Department;
  status?: ProjectStatus;
  search?: string;
  page?: number;
  pageSize?: number;
}

const PROJECT_INCLUDE = {
  createdBy: {
    select: { id: true, name: true, email: true, role: true },
  },
  members: {
    include: {
      user: {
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
      },
    },
    orderBy: { addedAt: "asc" as const },
  },
  tasks: {
    select: {
      id: true,
      status: true,
    },
  },
} satisfies Prisma.ProjectInclude;

function formatProjectSummary<
  T extends Prisma.ProjectGetPayload<{ include: typeof PROJECT_INCLUDE }>,
>(project: T) {
  const totalTasks = project.tasks.length;
  const completedTasks = project.tasks.filter(
    (t) => t.status === "COMPLETED"
  ).length;
  const inProgressTasks = project.tasks.filter(
    (t) => t.status === "IN_PROGRESS"
  ).length;
  const progressPercent =
    totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);

  return {
    id: project.id,
    name: project.name,
    description: project.description,
    status: project.status,
    department: project.department,
    createdById: project.createdById,
    createdBy: project.createdBy,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    members: project.members.map((m) => ({
      addedAt: m.addedAt,
      ...m.user,
    })),
    progress: {
      totalTasks,
      completedTasks,
      inProgressTasks,
      progressPercent,
    },
  };
}

export async function listProjects(actor: AuthActor, query: ListProjectsQuery) {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
  const skip = (page - 1) * pageSize;

  if (isManagerRole(actor.role)) {
    if (!actor.department) {
      throw new ForbiddenError("Manager account is missing a department.");
    }
    if (query.department && query.department !== actor.department) {
      throw new ForbiddenError(
        "Managers cannot access projects in other departments."
      );
    }
  } else if (actor.role === UserRole.EMPLOYEE) {
    if (query.department && query.department !== actor.department) {
      throw new ForbiddenError(
        "You cannot access projects in other departments."
      );
    }
  }

  const where: Prisma.ProjectWhereInput = {
    ...(actor.role === UserRole.ADMIN
      ? query.department
        ? { department: query.department }
        : {}
      : isManagerRole(actor.role)
        ? { department: actor.department! }
        : {
            department: actor.department!,
            members: { some: { userId: actor.id } },
          }),
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { description: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [rows, total] = await prisma.$transaction([
    prisma.project.findMany({
      where,
      include: PROJECT_INCLUDE,
      orderBy: { updatedAt: "desc" },
      skip,
      take: pageSize,
    }),
    prisma.project.count({ where }),
  ]);

  return {
    data: rows.map(formatProjectSummary),
    meta: {
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export async function getProjectById(actor: AuthActor, projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      ...PROJECT_INCLUDE,
      tasks: {
        include: {
          assignedTo: {
            select: { id: true, name: true, email: true, jobTitle: true },
          },
          createdBy: {
            select: { id: true, name: true, role: true },
          },
        },
        orderBy: { deadline: "asc" },
      },
    },
  });

  if (!project) {
    throw new NotFoundError("Project not found.");
  }

  const isMember = project.members.some((m) => m.userId === actor.id);
  if (!canAccessProject(actor, project, isMember)) {
    throw new ForbiddenError("You do not have access to this project.");
  }

  const totalTasks = project.tasks.length;
  const completedTasks = project.tasks.filter(
    (t) => t.status === "COMPLETED"
  ).length;
  const inProgressTasks = project.tasks.filter(
    (t) => t.status === "IN_PROGRESS"
  ).length;

  return {
    ...project,
    members: project.members.map((m) => ({
      addedAt: m.addedAt,
      ...m.user,
    })),
    progress: {
      totalTasks,
      completedTasks,
      inProgressTasks,
      progressPercent:
        totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100),
    },
  };
}

export async function createProject(
  actor: AuthActor,
  input: {
    name: string;
    description?: string | null;
    status: ProjectStatus;
    department: Department;
    memberIds: string[];
  },
  ipAddress?: string | null
) {
  requireManager(actor);

  if (isManagerRole(actor.role) && actor.department !== input.department) {
    throw new ForbiddenError(
      "Managers can only create projects within their own department."
    );
  }

  const uniqueMemberIds = Array.from(new Set(input.memberIds));

  return prisma.$transaction(async (tx) => {
    if (uniqueMemberIds.length > 0) {
      const members = await tx.user.findMany({
        where: { id: { in: uniqueMemberIds } },
        select: { id: true, department: true, isActive: true },
      });

      if (members.length !== uniqueMemberIds.length) {
        throw new NotFoundError("One or more selected project members do not exist.");
      }

      const invalidMember = members.find(
        (m) => !m.isActive || m.department !== input.department
      );
      if (invalidMember) {
        throw new AppError(
          "All project members must be active users belonging to the project's department.",
          400,
          "INVALID_PROJECT_MEMBER"
        );
      }
    }

    const project = await tx.project.create({
      data: {
        name: input.name.trim(),
        description: input.description?.trim() || null,
        status: input.status,
        department: input.department,
        createdById: actor.id,
        ...(uniqueMemberIds.length > 0
          ? {
              members: {
                create: uniqueMemberIds.map((userId) => ({ userId })),
              },
            }
          : {}),
      },
      include: PROJECT_INCLUDE,
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        action: "PROJECT_CREATED",
        targetType: "PROJECT",
        targetId: project.id,
        metadata: {
          name: project.name,
          department: project.department,
          memberCount: uniqueMemberIds.length,
        },
        ipAddress,
      },
      tx
    );

    return formatProjectSummary(project);
  }, TX_OPTIONS);
}

export async function updateProject(
  actor: AuthActor,
  projectId: string,
  input: {
    name?: string;
    description?: string | null;
    status?: ProjectStatus;
  },
  ipAddress?: string | null
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.project.findUnique({
      where: { id: projectId },
      select: { id: true, department: true, name: true, status: true },
    });

    if (!existing) {
      throw new NotFoundError("Project not found.");
    }

    if (!canManageProject(actor, existing.department)) {
      throw new ForbiddenError(
        "You do not have permission to update this project."
      );
    }

    const updated = await tx.project.update({
      where: { id: projectId },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.description !== undefined
          ? { description: input.description?.trim() || null }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
      include: PROJECT_INCLUDE,
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        action: "PROJECT_UPDATED",
        targetType: "PROJECT",
        targetId: updated.id,
        metadata: {
          name: updated.name,
          status: updated.status,
        },
        ipAddress,
      },
      tx
    );

    return formatProjectSummary(updated);
  }, TX_OPTIONS);
}

export async function addProjectMember(
  actor: AuthActor,
  projectId: string,
  userId: string,
  ipAddress?: string | null
) {
  return prisma.$transaction(async (tx) => {
    const project = await tx.project.findUnique({
      where: { id: projectId },
      select: { id: true, department: true },
    });
    if (!project) {
      throw new NotFoundError("Project not found.");
    }

    if (!canManageProject(actor, project.department)) {
      throw new ForbiddenError(
        "You do not have permission to manage members of this project."
      );
    }

    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, department: true, isActive: true },
    });
    if (!user) {
      throw new NotFoundError("User not found.");
    }
    if (!user.isActive || user.department !== project.department) {
      throw new AppError(
        "Project members must be active users in the project's department.",
        400,
        "INVALID_PROJECT_MEMBER"
      );
    }

    const membership = await tx.projectMember.upsert({
      where: {
        projectId_userId: { projectId, userId },
      },
      create: { projectId, userId },
      update: {},
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            department: true,
            jobTitle: true,
          },
        },
      },
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        action: "PROJECT_MEMBER_ADDED",
        targetType: "PROJECT",
        targetId: projectId,
        metadata: { userId },
        ipAddress,
      },
      tx
    );

    return membership;
  }, TX_OPTIONS);
}

export async function removeProjectMember(
  actor: AuthActor,
  projectId: string,
  userId: string,
  ipAddress?: string | null
) {
  return prisma.$transaction(async (tx) => {
    const project = await tx.project.findUnique({
      where: { id: projectId },
      select: { id: true, department: true },
    });
    if (!project) {
      throw new NotFoundError("Project not found.");
    }

    if (!canManageProject(actor, project.department)) {
      throw new ForbiddenError(
        "You do not have permission to manage members of this project."
      );
    }

    await tx.projectMember.deleteMany({
      where: { projectId, userId },
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        action: "PROJECT_MEMBER_REMOVED",
        targetType: "PROJECT",
        targetId: projectId,
        metadata: { userId },
        ipAddress,
      },
      tx
    );
  }, TX_OPTIONS);
}
