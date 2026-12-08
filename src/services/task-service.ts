import {
  Department,
  Prisma,
  TaskActivityType,
  TaskCategory,
  TaskPriority,
  TaskStatus,
  UserRole,
} from "@prisma/client";
import { writeAuditLog } from "@/lib/audit";
import { isManagerRole } from "@/lib/constants";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { prisma, TX_OPTIONS } from "@/lib/prisma";
import {
  AuthActor,
  canAccessTask,
  canAssignTask,
  canUpdateTask,
  requireManager,
} from "@/lib/rbac";

export interface ListTasksQuery {
  department?: Department;
  assignedToId?: string;
  priority?: TaskPriority;
  status?: TaskStatus;
  category?: TaskCategory;
  projectId?: string;
  overdue?: boolean;
  search?: string;
  page?: number;
  pageSize?: number;
}

const TASK_LIST_INCLUDE = {
  project: {
    select: { id: true, name: true, status: true, department: true },
  },
  assignedTo: {
    select: {
      id: true,
      employeeId: true,
      name: true,
      email: true,
      department: true,
      jobTitle: true,
      isActive: true,
    },
  },
  createdBy: {
    select: { id: true, name: true, email: true, role: true },
  },
  _count: {
    select: { activities: true, workSessions: true },
  },
} satisfies Prisma.TaskInclude;

export async function listTasks(actor: AuthActor, query: ListTasksQuery) {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
  const skip = (page - 1) * pageSize;

  if (isManagerRole(actor.role)) {
    if (!actor.department) {
      throw new ForbiddenError("Manager account is missing a department.");
    }
    if (query.department && query.department !== actor.department) {
      throw new ForbiddenError(
        "Managers cannot access tasks from other departments."
      );
    }
  } else if (actor.role === UserRole.EMPLOYEE) {
    if (query.department && query.department !== actor.department) {
      throw new ForbiddenError(
        "Employees cannot access tasks from other departments."
      );
    }
    if (query.assignedToId && query.assignedToId !== actor.id) {
      throw new ForbiddenError("Employees can only view tasks assigned to them.");
    }
  }

  const now = new Date();

  const where: Prisma.TaskWhereInput = {
    ...(actor.role === UserRole.ADMIN
      ? {
          ...(query.department ? { department: query.department } : {}),
          ...(query.assignedToId ? { assignedToId: query.assignedToId } : {}),
        }
      : isManagerRole(actor.role)
        ? {
            department: actor.department!,
            ...(query.assignedToId ? { assignedToId: query.assignedToId } : {}),
          }
        : {
            assignedToId: actor.id,
          }),
    ...(query.priority ? { priority: query.priority } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.category ? { category: query.category } : {}),
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(query.overdue
      ? {
          deadline: { lt: now },
          status: { not: TaskStatus.COMPLETED },
        }
      : {}),
    ...(query.search
      ? {
          OR: [
            { title: { contains: query.search, mode: "insensitive" } },
            { description: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [tasks, total] = await prisma.$transaction([
    prisma.task.findMany({
      where,
      include: TASK_LIST_INCLUDE,
      orderBy: [{ deadline: "asc" }, { createdAt: "desc" }],
      skip,
      take: pageSize,
    }),
    prisma.task.count({ where }),
  ]);

  return {
    data: tasks,
    meta: {
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export async function getTaskById(actor: AuthActor, taskId: string) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: {
      ...TASK_LIST_INCLUDE,
      activities: {
        include: {
          user: {
            select: { id: true, name: true, email: true, role: true },
          },
        },
        orderBy: { createdAt: "desc" },
      },
      workSessions: {
        include: {
          user: {
            select: { id: true, name: true },
          },
        },
        orderBy: { startedAt: "desc" },
        take: 25,
      },
    },
  });

  if (!task) {
    throw new NotFoundError("Task not found.");
  }

  if (!canAccessTask(actor, task)) {
    throw new ForbiddenError("You do not have access to this task.");
  }

  return task;
}

export async function createTask(
  actor: AuthActor,
  input: {
    title: string;
    description: string;
    department: Department;
    category: TaskCategory;
    priority: TaskPriority;
    assignedToId: string;
    projectId?: string | null;
    deadline: Date;
  },
  ipAddress?: string | null
) {
  requireManager(actor);

  if (isManagerRole(actor.role) && actor.department !== input.department) {
    throw new ForbiddenError(
      "Managers can only create tasks for their own department."
    );
  }

  return prisma.$transaction(async (tx) => {
    const assignee = await tx.user.findUnique({
      where: { id: input.assignedToId },
      select: {
        id: true,
        name: true,
        role: true,
        department: true,
        isActive: true,
      },
    });

    if (!assignee) {
      throw new NotFoundError("Assigned employee was not found.");
    }

    const assignmentCheck = canAssignTask(actor, assignee, input.department);
    if (!assignmentCheck.allowed) {
      throw new AppError(
        assignmentCheck.reason,
        isManagerRole(actor.role) && actor.department !== assignee.department
          ? 403
          : 400,
        "INVALID_TASK_ASSIGNMENT"
      );
    }

    if (input.projectId) {
      const project = await tx.project.findUnique({
        where: { id: input.projectId },
        select: { id: true, department: true },
      });
      if (!project) {
        throw new NotFoundError("Associated project was not found.");
      }
      if (project.department !== input.department) {
        throw new AppError(
          "The associated project must belong to the same department as the task.",
          400,
          "PROJECT_DEPARTMENT_MISMATCH"
        );
      }
    }

    const task = await tx.task.create({
      data: {
        title: input.title.trim(),
        description: input.description.trim(),
        status: TaskStatus.TODO,
        priority: input.priority,
        category: input.category,
        department: input.department,
        projectId: input.projectId ?? null,
        assignedToId: assignee.id,
        createdById: actor.id,
        deadline: input.deadline,
      },
      include: TASK_LIST_INCLUDE,
    });

    await tx.taskActivity.create({
      data: {
        taskId: task.id,
        userId: actor.id,
        type: TaskActivityType.CREATED,
        message: `Task created and assigned to ${assignee.name}.`,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        action: "TASK_CREATED",
        targetType: "TASK",
        targetId: task.id,
        metadata: {
          department: task.department,
          assignedToId: task.assignedToId,
          priority: task.priority,
        },
        ipAddress,
      },
      tx
    );

    return task;
  }, TX_OPTIONS);
}

export async function updateTask(
  actor: AuthActor,
  taskId: string,
  input: {
    title?: string;
    description?: string;
    status?: TaskStatus;
    priority?: TaskPriority;
    category?: TaskCategory;
    department?: Department;
    assignedToId?: string;
    projectId?: string | null;
    deadline?: Date;
  },
  ipAddress?: string | null
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        title: true,
        description: true,
        status: true,
        priority: true,
        category: true,
        department: true,
        projectId: true,
        assignedToId: true,
        createdById: true,
        deadline: true,
      },
    });

    if (!existing) {
      throw new NotFoundError("Task not found.");
    }

    const updateCheck = canUpdateTask(actor, existing, input);
    if (!updateCheck.allowed) {
      throw new ForbiddenError(updateCheck.reason);
    }

    const nextDepartment = input.department ?? existing.department;
    const nextAssignedToId = input.assignedToId ?? existing.assignedToId;
    const nextProjectId =
      input.projectId !== undefined ? input.projectId : existing.projectId;

    let assigneeNameForLog: string | null = null;

    if (
      input.assignedToId !== undefined ||
      input.department !== undefined
    ) {
      const assignee = await tx.user.findUnique({
        where: { id: nextAssignedToId },
        select: {
          id: true,
          name: true,
          role: true,
          department: true,
          isActive: true,
        },
      });
      if (!assignee) {
        throw new NotFoundError("Assigned employee was not found.");
      }
      const assignCheck = canAssignTask(actor, assignee, nextDepartment);
      if (!assignCheck.allowed) {
        throw new AppError(
          assignCheck.reason,
          400,
          "INVALID_TASK_ASSIGNMENT"
        );
      }
      assigneeNameForLog = assignee.name;
    }

    if (nextProjectId) {
      const project = await tx.project.findUnique({
        where: { id: nextProjectId },
        select: { id: true, department: true },
      });
      if (!project) {
        throw new NotFoundError("Associated project was not found.");
      }
      if (project.department !== nextDepartment) {
        throw new AppError(
          "The associated project must belong to the same department as the task.",
          400,
          "PROJECT_DEPARTMENT_MISMATCH"
        );
      }
    }

    const updated = await tx.task.update({
      where: { id: existing.id },
      data: {
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.description !== undefined
          ? { description: input.description.trim() }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        department: nextDepartment,
        assignedToId: nextAssignedToId,
        projectId: nextProjectId,
        ...(input.deadline !== undefined ? { deadline: input.deadline } : {}),
      },
      include: TASK_LIST_INCLUDE,
    });

    if (input.status !== undefined && input.status !== existing.status) {
      await tx.taskActivity.create({
        data: {
          taskId: updated.id,
          userId: actor.id,
          type: TaskActivityType.STATUS_CHANGED,
          message: `Status changed from ${existing.status} to ${input.status}.`,
        },
      });
    }

    const updatedFields: string[] = [];
    if (input.title !== undefined && input.title.trim() !== existing.title) {
      updatedFields.push("title");
    }
    if (
      input.description !== undefined &&
      input.description.trim() !== existing.description
    ) {
      updatedFields.push("description");
    }
    if (input.priority !== undefined && input.priority !== existing.priority) {
      updatedFields.push(`priority (${existing.priority} → ${input.priority})`);
    }
    if (input.category !== undefined && input.category !== existing.category) {
      updatedFields.push(`category (${input.category})`);
    }
    if (
      input.department !== undefined &&
      input.department !== existing.department
    ) {
      updatedFields.push(`department (${input.department})`);
    }
    if (
      input.assignedToId !== undefined &&
      input.assignedToId !== existing.assignedToId
    ) {
      updatedFields.push(
        `assignee (${assigneeNameForLog ?? input.assignedToId})`
      );
    }
    if (
      input.projectId !== undefined &&
      input.projectId !== existing.projectId
    ) {
      updatedFields.push("project");
    }
    if (
      input.deadline !== undefined &&
      input.deadline.getTime() !== existing.deadline.getTime()
    ) {
      updatedFields.push("deadline");
    }

    if (updatedFields.length > 0) {
      await tx.taskActivity.create({
        data: {
          taskId: updated.id,
          userId: actor.id,
          type: TaskActivityType.UPDATED,
          message: `Updated ${updatedFields.join(", ")}.`,
        },
      });
    }

    if (
      updatedFields.length > 0 ||
      (input.status !== undefined && input.status !== existing.status)
    ) {
      await writeAuditLog(
        {
          actorId: actor.id,
          action: "TASK_UPDATED",
          targetType: "TASK",
          targetId: updated.id,
          metadata: {
            status: updated.status,
            updatedFields,
          },
          ipAddress,
        },
        tx
      );
    }

    return updated;
  }, TX_OPTIONS);
}

export async function addTaskComment(
  actor: AuthActor,
  taskId: string,
  message: string
) {
  return prisma.$transaction(async (tx) => {
    const task = await tx.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        department: true,
        assignedToId: true,
        createdById: true,
      },
    });

    if (!task) {
      throw new NotFoundError("Task not found.");
    }

    if (!canAccessTask(actor, task)) {
      throw new ForbiddenError("You do not have access to comment on this task.");
    }

    return tx.taskActivity.create({
      data: {
        taskId: task.id,
        userId: actor.id,
        type: TaskActivityType.COMMENT,
        message: message.trim(),
      },
      include: {
        user: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
    });
  }, TX_OPTIONS);
}
