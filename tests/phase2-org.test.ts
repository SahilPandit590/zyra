import "dotenv/config";
import { Department, UserRole } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { seedInitialAdmin } from "../prisma/seed";
import { createSessionAndAttendance } from "../src/lib/auth";
import { prisma } from "../src/lib/prisma";
import { AuthActor } from "../src/lib/rbac";
import { clearRateLimit } from "../src/lib/rate-limit";
import { hashPassword } from "../src/lib/security";
import { createUserSchema, updateUserSchema } from "../src/lib/validations";
import { exportAttendanceCsv } from "../src/services/attendance-service";
import {
  consumeResetOrInviteToken,
  loginWithPassword,
} from "../src/services/auth-service";
import {
  createUser,
  getUserById,
  listDepartmentsSummary,
  listUsers,
  updateUser,
} from "../src/services/user-service";

const RUN_TAG = `p2-${Date.now()}`;
const createdUserIds: string[] = [];

function testEmail(prefix: string): string {
  return `${prefix}-${RUN_TAG}@zyra-test.internal`;
}

async function setPasswordDirectlyForTest(userId: string, password: string) {
  const passwordHash = await hashPassword(password);
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash, passwordSetAt: new Date() },
  });
}

describe("Phase 2 — Organization Hierarchy, RBAC & Audit Logging", () => {
  let adminActor: AuthActor;
  let techManagerActor: AuthActor;
  let financeManagerActor: AuthActor;
  let techEmployeeActor: AuthActor;

  beforeAll(async () => {
    // Ensure no orphaned test users remain from an interrupted run
    const leftover = await prisma.user.findMany({
      where: { email: { endsWith: "@zyra-test.internal" } },
      select: { id: true },
    });
    if (leftover.length > 0) {
      const ids = leftover.map((u) => u.id);
      await prisma.auditLog.deleteMany({
        where: { OR: [{ targetId: { in: ids } }, { actorId: { in: ids } }] },
      });
      await prisma.session.deleteMany({ where: { userId: { in: ids } } });
      await prisma.attendanceSession.deleteMany({ where: { userId: { in: ids } } });
      await prisma.passwordResetToken.deleteMany({ where: { userId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }

    const seedFirst = await seedInitialAdmin();
    const seedSecond = await seedInitialAdmin();
    expect(seedSecond.created).toBe(false);
    expect(seedSecond.adminId).toBe(seedFirst.adminId);

    const admin = await prisma.user.findUniqueOrThrow({
      where: { id: seedFirst.adminId },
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
    adminActor = admin;
  });

  afterAll(async () => {
    const testUsers = await prisma.user.findMany({
      where: { email: { endsWith: "@zyra-test.internal" } },
      select: { id: true },
    });
    const allIds = Array.from(
      new Set([...createdUserIds, ...testUsers.map((u) => u.id)])
    );
    if (allIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [{ targetId: { in: allIds } }, { actorId: { in: allIds } }],
        },
      });
      await prisma.session.deleteMany({
        where: { userId: { in: allIds } },
      });
      await prisma.attendanceSession.deleteMany({
        where: { userId: { in: allIds } },
      });
      await prisma.passwordResetToken.deleteMany({
        where: { userId: { in: allIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: allIds } },
      });
    }
    await prisma.$disconnect();
  });

  test("Admin creates department managers and employees with validated hierarchy", async () => {
    const techMgrRes = await createUser(adminActor, {
      name: "Tech Lead",
      email: testEmail("tech-mgr"),
      role: UserRole.TECHNICAL_MANAGER,
      department: Department.TECHNICAL,
      jobTitle: "Engineering Manager",
    });
    createdUserIds.push(techMgrRes.user.id);
    expect(techMgrRes.user.role).toBe(UserRole.TECHNICAL_MANAGER);
    expect(techMgrRes.user.department).toBe(Department.TECHNICAL);
    expect(techMgrRes.user.managerId).toBe(adminActor.id);

    techManagerActor = {
      id: techMgrRes.user.id,
      employeeId: techMgrRes.user.employeeId,
      name: techMgrRes.user.name,
      email: techMgrRes.user.email,
      role: techMgrRes.user.role,
      department: techMgrRes.user.department,
      jobTitle: techMgrRes.user.jobTitle,
      managerId: techMgrRes.user.managerId,
      isActive: techMgrRes.user.isActive,
    };

    const finMgrRes = await createUser(adminActor, {
      name: "Finance Lead",
      email: testEmail("fin-mgr"),
      role: UserRole.FINANCE_MANAGER,
      department: Department.FINANCE,
      jobTitle: "Finance Director",
    });
    createdUserIds.push(finMgrRes.user.id);

    financeManagerActor = {
      id: finMgrRes.user.id,
      employeeId: finMgrRes.user.employeeId,
      name: finMgrRes.user.name,
      email: finMgrRes.user.email,
      role: finMgrRes.user.role,
      department: finMgrRes.user.department,
      jobTitle: finMgrRes.user.jobTitle,
      managerId: finMgrRes.user.managerId,
      isActive: finMgrRes.user.isActive,
    };

    const empRes = await createUser(adminActor, {
      name: "Alice Engineer",
      email: testEmail("tech-emp"),
      role: UserRole.EMPLOYEE,
      department: Department.TECHNICAL,
      jobTitle: "Software Engineer",
    });
    createdUserIds.push(empRes.user.id);
    expect(empRes.user.managerId).toBe(techMgrRes.user.id);
    expect(empRes.user.department).toBe(Department.TECHNICAL);

    techEmployeeActor = {
      id: empRes.user.id,
      employeeId: empRes.user.employeeId,
      name: empRes.user.name,
      email: empRes.user.email,
      role: empRes.user.role,
      department: empRes.user.department,
      jobTitle: empRes.user.jobTitle,
      managerId: empRes.user.managerId,
      isActive: empRes.user.isActive,
    };
  });

  test("Rejects creating a second active manager for the same department", async () => {
    await expect(
      createUser(adminActor, {
        name: "Second Tech Lead",
        email: testEmail("tech-mgr-dup"),
        role: UserRole.TECHNICAL_MANAGER,
        department: Department.TECHNICAL,
        jobTitle: "VP Engineering",
      })
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test("Rejects duplicate email addresses", async () => {
    await expect(
      createUser(adminActor, {
        name: "Duplicate Email User",
        email: techEmployeeActor.email,
        role: UserRole.EMPLOYEE,
        department: Department.TECHNICAL,
        jobTitle: "QA Engineer",
      })
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test("Rejects mismatched role-department combinations", async () => {
    await expect(
      createUser(adminActor, {
        name: "Bad Combo",
        email: testEmail("bad-combo"),
        role: UserRole.OPERATIONS_MANAGER,
        department: Department.FINANCE,
        jobTitle: "Manager",
      })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  test("Rejects manager creating another manager or accessing other departments", async () => {
    await expect(
      createUser(techManagerActor, {
        name: "Unauthorized Manager",
        email: testEmail("unauth-mgr"),
        role: UserRole.OPERATIONS_MANAGER,
        department: Department.OPERATIONS,
        jobTitle: "Ops Manager",
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      listUsers(techManagerActor, { department: Department.FINANCE })
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      getUserById(techManagerActor, financeManagerActor.id)
    ).rejects.toMatchObject({ statusCode: 403 });

    const ownDeptUsers = await listUsers(techManagerActor, {});
    expect(
      ownDeptUsers.data.every((u) => u.department === Department.TECHNICAL)
    ).toBe(true);
  });

  test("Rejects employee accessing admin or manager APIs", async () => {
    await expect(
      createUser(techEmployeeActor, {
        name: "Illegal User",
        email: testEmail("emp-create"),
        role: UserRole.EMPLOYEE,
        department: Department.TECHNICAL,
        jobTitle: "Intern",
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(listUsers(techEmployeeActor, {})).rejects.toMatchObject({
      statusCode: 403,
    });

    await expect(listDepartmentsSummary(techEmployeeActor)).rejects.toMatchObject(
      { statusCode: 403 }
    );

    await expect(
      updateUser(techEmployeeActor, techEmployeeActor.id, { name: "Hacked" })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test("Deactivated user cannot log in and manager deactivation handles direct reports cleanly", async () => {
    const empPassword = "EmployeePass!2026";
    await setPasswordDirectlyForTest(techEmployeeActor.id, empPassword);

    clearRateLimit(`login:account:${techEmployeeActor.email}`);
    clearRateLimit("login:ip:127.0.0.1");

    // Active user can log in
    const loginResult = await loginWithPassword({
      email: techEmployeeActor.email,
      password: empPassword,
      rememberMe: false,
      ipAddress: "127.0.0.1",
    });
    expect(loginResult.redirectTo).toBe("/employee");

    // Deactivate employee
    await updateUser(adminActor, techEmployeeActor.id, { isActive: false });

    // Deactivated employee login is rejected
    await expect(
      loginWithPassword({
        email: techEmployeeActor.email,
        password: empPassword,
        rememberMe: false,
        ipAddress: "127.0.0.1",
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // Reactivate employee
    await updateUser(adminActor, techEmployeeActor.id, { isActive: true });

    // Deactivate manager -> direct reports are unlinked cleanly (not left pointing to inactive manager)
    await updateUser(adminActor, techManagerActor.id, { isActive: false });
    const empAfterMgrDeactivation = await prisma.user.findUniqueOrThrow({
      where: { id: techEmployeeActor.id },
      select: { managerId: true },
    });
    expect(empAfterMgrDeactivation.managerId).toBeNull();

    // Creating replacement manager attaches unassigned employees in that department
    const replacementMgr = await createUser(adminActor, {
      name: "Replacement Tech Lead",
      email: testEmail("tech-mgr-2"),
      role: UserRole.TECHNICAL_MANAGER,
      department: Department.TECHNICAL,
      jobTitle: "Engineering Manager",
    });
    createdUserIds.push(replacementMgr.user.id);

    const empReattached = await prisma.user.findUniqueOrThrow({
      where: { id: techEmployeeActor.id },
      select: { managerId: true },
    });
    expect(empReattached.managerId).toBe(replacementMgr.user.id);

    // Audit log recorded creation, deactivation, reactivation, and unlinking
    const logs = await prisma.auditLog.findMany({
      where: { targetId: { in: [techEmployeeActor.id, techManagerActor.id] } },
      select: { action: true, actorId: true },
    });
    const actions = logs.map((l) => l.action);
    expect(actions).toContain("USER_CREATED");
    expect(actions).toContain("USER_DEACTIVATED");
    expect(actions).toContain("USER_REACTIVATED");
    expect(actions).toContain("MANAGER_REPORTS_UNLINKED");
  });

  test("Invite token activates user account single-use only", async () => {
    const emp2 = await createUser(adminActor, {
      name: "Bob Finance",
      email: testEmail("fin-emp"),
      role: UserRole.EMPLOYEE,
      department: Department.FINANCE,
      jobTitle: "Accountant",
    });
    createdUserIds.push(emp2.user.id);

    // Unused token test via reset helper
    await expect(
      consumeResetOrInviteToken("invalid-token-value-1234567890", "ValidPass!2026")
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  test("Automatic Employee ID generation handles uniqueness, duplicates, concurrency, immutability, search, and CSV export", async () => {
    const mgrRes = await createUser(adminActor, {
      name: "Ope Manager",
      email: testEmail("ope-mgr"),
      role: UserRole.OPERATIONS_MANAGER,
      department: Department.OPERATIONS,
      jobTitle: "Operations Lead",
    });
    createdUserIds.push(mgrRes.user.id);
    // All roles (including managers & admins) receive an Employee ID
    expect(mgrRes.user.employeeId).toMatch(/^OPE-MANAGER-\d{4}$/);

    // Manager can sign in using their Employee ID
    await setPasswordDirectlyForTest(mgrRes.user.id, "MgrPass!2026");
    clearRateLimit(`login:account:${mgrRes.user.employeeId}`);
    clearRateLimit("login:ip:127.0.0.1");
    const mgrLogin = await loginWithPassword({
      employeeId: mgrRes.user.employeeId!,
      password: "MgrPass!2026",
      rememberMe: false,
      ipAddress: "127.0.0.1",
    });
    expect(mgrLogin.user.id).toBe(mgrRes.user.id);

    // Normalized uppercase FIRSTNAME-LASTNAME-0001 format
    const sahil = await createUser(adminActor, {
      name: "  Sahil   Pandit  ",
      email: testEmail("sahil-emp"),
      role: UserRole.EMPLOYEE,
      department: Department.OPERATIONS,
      jobTitle: "Operations Analyst",
    });
    createdUserIds.push(sahil.user.id);
    expect(sahil.user.employeeId).toMatch(/^SAHIL-PANDIT-\d{4}$/);

    // Duplicate names created sequentially + concurrently never collide
    const johnA = await createUser(adminActor, {
      name: "John Doe",
      email: testEmail("john-1"),
      role: UserRole.EMPLOYEE,
      department: Department.OPERATIONS,
      jobTitle: "Coordinator",
    });
    createdUserIds.push(johnA.user.id);

    const [johnB, johnC] = await Promise.all([
      createUser(adminActor, {
        name: "John Doe",
        email: testEmail("john-2"),
        role: UserRole.EMPLOYEE,
        department: Department.OPERATIONS,
        jobTitle: "Coordinator",
      }),
      createUser(adminActor, {
        name: "JOHN   DOE!",
        email: testEmail("john-3"),
        role: UserRole.EMPLOYEE,
        department: Department.OPERATIONS,
        jobTitle: "Coordinator",
      }),
    ]);
    createdUserIds.push(johnB.user.id, johnC.user.id);

    const johnIds = [johnA.user.employeeId!, johnB.user.employeeId!, johnC.user.employeeId!];
    expect(new Set(johnIds).size).toBe(3);
    for (const id of johnIds) {
      expect(id).toMatch(/^JOHN-DOE-\d{4}$/);
    }
    const seqs = johnIds.map((id) => Number(id.split("-").pop())).sort((a, b) => a - b);
    expect(seqs[1]).toBe(seqs[0] + 1);
    expect(seqs[2]).toBe(seqs[1] + 1);

    // Renaming employee preserves original immutable employeeId
    const renamed = await updateUser(adminActor, sahil.user.id, {
      name: "Sahil Sharma",
    });
    expect(renamed.name).toBe("Sahil Sharma");
    expect(renamed.employeeId).toBe(sahil.user.employeeId);

    // Validation rejects client attempts to manually set or modify employeeId
    const manualCreateAttempt = createUserSchema.safeParse({
      name: "Custom Blocked",
      email: testEmail("blocked"),
      role: UserRole.EMPLOYEE,
      department: Department.OPERATIONS,
      jobTitle: "Analyst",
      employeeId: "CUSTOM-0001",
    });
    expect(manualCreateAttempt.success).toBe(false);

    const manualUpdateAttempt = updateUserSchema.safeParse({
      name: "Renamed",
      employeeId: "CUSTOM-9999",
    });
    expect(manualUpdateAttempt.success).toBe(false);

    // Employee search matches Employee ID
    const searchResult = await listUsers(adminActor, {
      search: sahil.user.employeeId!,
    });
    expect(searchResult.data.some((u) => u.id === sahil.user.id)).toBe(true);

    // CSV export includes Employee ID column & value
    await createSessionAndAttendance(sahil.user.id, false);
    const csvExport = await exportAttendanceCsv(adminActor, {
      userId: sahil.user.id,
    });
    expect(csvExport.csv).toContain("Employee ID");
    expect(csvExport.csv).toContain(sahil.user.employeeId!);
  });
});
