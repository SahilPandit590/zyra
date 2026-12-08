import { Department, TaskStatus, UserRole } from "@prisma/client";
import { isManagerRole } from "./constants";
import { ForbiddenError } from "./errors";

export interface AuthActor {
  id: string;
  employeeId: string | null;
  name: string;
  email: string;
  role: UserRole;
  department: Department | null;
  jobTitle: string;
  managerId: string | null;
  isActive: boolean;
}

export interface TaskTargetSummary {
  id: string;
  department: Department;
  assignedToId: string;
  createdById: string;
}

export interface TaskUpdateRequestShape {
  title?: unknown;
  description?: unknown;
  status?: TaskStatus;
  priority?: unknown;
  category?: unknown;
  department?: unknown;
  assignedToId?: unknown;
  projectId?: unknown;
  deadline?: unknown;
}

export interface AssigneeTargetSummary {
  id: string;
  role: UserRole;
  department: Department | null;
  isActive: boolean;
}

export interface ProjectTargetSummary {
  id: string;
  department: Department;
}

export function requireAdmin(actor: AuthActor): void {
  if (actor.role !== UserRole.ADMIN) {
    throw new ForbiddenError("Administrator privileges are required.");
  }
}

export function requireManager(actor: AuthActor): void {
  if (actor.role !== UserRole.ADMIN && !isManagerRole(actor.role)) {
    throw new ForbiddenError("Manager or administrator privileges are required.");
  }
}

export function requireDepartmentAccess(
  actor: AuthActor,
  department: Department
): void {
  if (actor.role === UserRole.ADMIN) {
    return;
  }
  if (isManagerRole(actor.role)) {
    if (actor.department === department) {
      return;
    }
    throw new ForbiddenError(
      "Managers can only access records in their own department."
    );
  }
  if (actor.department !== department) {
    throw new ForbiddenError("You do not have access to this department.");
  }
}

export function canAssignTask(
  actor: AuthActor,
  assignee: AssigneeTargetSummary,
  taskDepartment: Department
): { allowed: true } | { allowed: false; reason: string } {
  if (actor.role === UserRole.EMPLOYEE) {
    return { allowed: false, reason: "Employees cannot assign tasks." };
  }

  if (!assignee.isActive) {
    return {
      allowed: false,
      reason: "Tasks can only be assigned to active employees.",
    };
  }

  if (assignee.role !== UserRole.EMPLOYEE) {
    return {
      allowed: false,
      reason: "Tasks can only be assigned to employee accounts.",
    };
  }

  if (!assignee.department || assignee.department !== taskDepartment) {
    return {
      allowed: false,
      reason: "The task department must match the assigned employee's department.",
    };
  }

  if (isManagerRole(actor.role) && actor.department !== taskDepartment) {
    return {
      allowed: false,
      reason: "Managers can only assign tasks within their own department.",
    };
  }

  return { allowed: true };
}

export function canAccessTask(
  actor: AuthActor,
  task: TaskTargetSummary
): boolean {
  if (actor.role === UserRole.ADMIN) {
    return true;
  }
  if (isManagerRole(actor.role)) {
    return actor.department === task.department;
  }
  return task.assignedToId === actor.id;
}

export function canUpdateTask(
  actor: AuthActor,
  task: TaskTargetSummary,
  patch: TaskUpdateRequestShape
): { allowed: true } | { allowed: false; reason: string } {
  if (actor.role === UserRole.ADMIN) {
    return { allowed: true };
  }

  if (isManagerRole(actor.role)) {
    if (actor.department !== task.department) {
      return {
        allowed: false,
        reason: "Managers can only update tasks in their own department.",
      };
    }
    if (
      patch.department !== undefined &&
      patch.department !== actor.department
    ) {
      return {
        allowed: false,
        reason: "Managers cannot move tasks to another department.",
      };
    }
    return { allowed: true };
  }

  // Employee: can only update status on tasks assigned to them
  if (task.assignedToId !== actor.id) {
    return {
      allowed: false,
      reason: "You can only update tasks assigned to you.",
    };
  }

  const protectedFields: Array<keyof TaskUpdateRequestShape> = [
    "title",
    "description",
    "priority",
    "category",
    "department",
    "assignedToId",
    "projectId",
    "deadline",
  ];

  for (const field of protectedFields) {
    if (patch[field] !== undefined) {
      return {
        allowed: false,
        reason: `Employees cannot modify protected task field "${field}".`,
      };
    }
  }

  if (patch.status === undefined) {
    return {
      allowed: false,
      reason: "No permitted task update fields were provided.",
    };
  }

  return { allowed: true };
}

export function canAccessProject(
  actor: AuthActor,
  project: ProjectTargetSummary,
  isProjectMember: boolean
): boolean {
  if (actor.role === UserRole.ADMIN) {
    return true;
  }
  if (isManagerRole(actor.role)) {
    return actor.department === project.department;
  }
  return isProjectMember && actor.department === project.department;
}

export function canManageProject(
  actor: AuthActor,
  projectDepartment: Department
): boolean {
  if (actor.role === UserRole.ADMIN) {
    return true;
  }
  if (isManagerRole(actor.role)) {
    return actor.department === projectDepartment;
  }
  return false;
}
