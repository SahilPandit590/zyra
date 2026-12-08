import { Department, TaskStatus, UserRole } from "@prisma/client";
import { describe, expect, test } from "vitest";
import {
  AuthActor,
  canAccessProject,
  canAccessTask,
  canAssignTask,
  canUpdateTask,
  requireAdmin,
  requireDepartmentAccess,
} from "../rbac";

const adminActor: AuthActor = {
  id: "admin-1",
  employeeId: null,
  name: "Admin",
  email: "admin@zyra.internal",
  role: UserRole.ADMIN,
  department: null,
  jobTitle: "System Administrator",
  managerId: null,
  isActive: true,
};

const techManager: AuthActor = {
  id: "mgr-tech",
  employeeId: null,
  name: "Tech Manager",
  email: "techmgr@zyra.internal",
  role: UserRole.TECHNICAL_MANAGER,
  department: Department.TECHNICAL,
  jobTitle: "Engineering Manager",
  managerId: "admin-1",
  isActive: true,
};

const techEmployee: AuthActor = {
  id: "emp-tech",
  employeeId: "TECH-EMPLOYEE-0001",
  name: "Tech Employee",
  email: "dev@zyra.internal",
  role: UserRole.EMPLOYEE,
  department: Department.TECHNICAL,
  jobTitle: "Software Engineer",
  managerId: "mgr-tech",
  isActive: true,
};

const financeEmployee: AuthActor = {
  id: "emp-fin",
  employeeId: "FINANCE-EMPLOYEE-0001",
  name: "Finance Employee",
  email: "fin@zyra.internal",
  role: UserRole.EMPLOYEE,
  department: Department.FINANCE,
  jobTitle: "Financial Analyst",
  managerId: "mgr-fin",
  isActive: true,
};

describe("RBAC authorization rules", () => {
  test("requireAdmin rejects managers and employees", () => {
    expect(() => requireAdmin(adminActor)).not.toThrow();
    expect(() => requireAdmin(techManager)).toThrow();
    expect(() => requireAdmin(techEmployee)).toThrow();
  });

  test("requireDepartmentAccess isolates managers to own department", () => {
    expect(() =>
      requireDepartmentAccess(adminActor, Department.FINANCE)
    ).not.toThrow();
    expect(() =>
      requireDepartmentAccess(techManager, Department.TECHNICAL)
    ).not.toThrow();
    expect(() =>
      requireDepartmentAccess(techManager, Department.FINANCE)
    ).toThrow();
  });

  test("canAssignTask enforces active employee, department match, and manager scope", () => {
    expect(
      canAssignTask(adminActor, financeEmployee, Department.FINANCE)
    ).toEqual({ allowed: true });

    expect(
      canAssignTask(techManager, techEmployee, Department.TECHNICAL)
    ).toEqual({ allowed: true });

    // Manager cannot assign to another department
    expect(
      canAssignTask(techManager, financeEmployee, Department.FINANCE).allowed
    ).toBe(false);

    // Task department must match assignee department
    expect(
      canAssignTask(adminActor, techEmployee, Department.FINANCE).allowed
    ).toBe(false);

    // Inactive employee cannot be assigned
    expect(
      canAssignTask(
        adminActor,
        { ...techEmployee, isActive: false },
        Department.TECHNICAL
      ).allowed
    ).toBe(false);

    // Employee cannot assign work
    expect(
      canAssignTask(techEmployee, techEmployee, Department.TECHNICAL).allowed
    ).toBe(false);
  });

  test("canUpdateTask prevents employees from modifying protected fields", () => {
    const task = {
      id: "task-1",
      department: Department.TECHNICAL,
      assignedToId: techEmployee.id,
      createdById: techManager.id,
    };

    expect(
      canUpdateTask(techEmployee, task, { status: TaskStatus.IN_PROGRESS })
    ).toEqual({ allowed: true });

    expect(
      canUpdateTask(techEmployee, task, {
        status: TaskStatus.IN_PROGRESS,
        priority: "URGENT",
      }).allowed
    ).toBe(false);

    expect(
      canUpdateTask(techEmployee, task, {
        assignedToId: financeEmployee.id,
      }).allowed
    ).toBe(false);

    // Cannot update someone else's task
    expect(
      canUpdateTask(
        financeEmployee,
        task,
        { status: TaskStatus.COMPLETED }
      ).allowed
    ).toBe(false);
  });

  test("canAccessTask and canAccessProject restrict cross-department visibility", () => {
    const task = {
      id: "task-1",
      department: Department.TECHNICAL,
      assignedToId: techEmployee.id,
      createdById: techManager.id,
    };
    expect(canAccessTask(adminActor, task)).toBe(true);
    expect(canAccessTask(techManager, task)).toBe(true);
    expect(canAccessTask(techEmployee, task)).toBe(true);
    expect(canAccessTask(financeEmployee, task)).toBe(false);

    const project = { id: "proj-1", department: Department.TECHNICAL };
    expect(canAccessProject(adminActor, project, false)).toBe(true);
    expect(canAccessProject(techManager, project, false)).toBe(true);
    expect(canAccessProject(techEmployee, project, true)).toBe(true);
    expect(canAccessProject(techEmployee, project, false)).toBe(false);
  });
});
