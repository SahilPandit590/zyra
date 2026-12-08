import { Department, UserRole } from "@prisma/client";
import { describe, expect, test } from "vitest";
import {
  computeAttendancePresence,
  getDashboardPathForRole,
  validateRoleDepartmentCombination,
} from "../constants";

describe("validateRoleDepartmentCombination", () => {
  test("allows ADMIN only without a department", () => {
    expect(validateRoleDepartmentCombination(UserRole.ADMIN, null)).toEqual({
      valid: true,
    });
    expect(
      validateRoleDepartmentCombination(UserRole.ADMIN, Department.TECHNICAL)
        .valid
    ).toBe(false);
  });

  test("validates exact manager-to-department mapping", () => {
    expect(
      validateRoleDepartmentCombination(
        UserRole.TECHNICAL_MANAGER,
        Department.TECHNICAL
      )
    ).toEqual({ valid: true });
    expect(
      validateRoleDepartmentCombination(
        UserRole.FINANCE_MANAGER,
        Department.FINANCE
      )
    ).toEqual({ valid: true });
    expect(
      validateRoleDepartmentCombination(
        UserRole.TECHNICAL_MANAGER,
        Department.FINANCE
      ).valid
    ).toBe(false);
  });

  test("requires a department for EMPLOYEE", () => {
    expect(
      validateRoleDepartmentCombination(UserRole.EMPLOYEE, null).valid
    ).toBe(false);
    expect(
      validateRoleDepartmentCombination(
        UserRole.EMPLOYEE,
        Department.OPERATIONS
      )
    ).toEqual({ valid: true });
  });
});

describe("getDashboardPathForRole", () => {
  test("maps roles to expected dashboard roots", () => {
    expect(getDashboardPathForRole(UserRole.ADMIN)).toBe("/admin");
    expect(getDashboardPathForRole(UserRole.TECHNICAL_MANAGER)).toBe("/manager");
    expect(getDashboardPathForRole(UserRole.HUMAN_RESOURCE_MANAGER)).toBe(
      "/manager"
    );
    expect(getDashboardPathForRole(UserRole.EMPLOYEE)).toBe("/employee");
  });
});

describe("computeAttendancePresence", () => {
  const now = new Date("2026-12-08T12:00:00.000Z");

  test("returns OFFLINE when logoutAt is set", () => {
    expect(
      computeAttendancePresence(
        new Date("2026-12-08T11:59:30.000Z"),
        new Date("2026-12-08T11:59:30.000Z"),
        now
      )
    ).toBe("OFFLINE");
  });

  test("returns ONLINE within online threshold", () => {
    expect(
      computeAttendancePresence(
        null,
        new Date("2026-12-08T11:59:00.000Z"),
        now
      )
    ).toBe("ONLINE");
  });

  test("returns RECENTLY_ACTIVE between online and recent thresholds", () => {
    expect(
      computeAttendancePresence(
        null,
        new Date("2026-12-08T11:52:00.000Z"),
        now
      )
    ).toBe("RECENTLY_ACTIVE");
  });

  test("returns OFFLINE when heartbeat is stale even if logoutAt is null", () => {
    expect(
      computeAttendancePresence(
        null,
        new Date("2026-12-08T11:30:00.000Z"),
        now
      )
    ).toBe("OFFLINE");
  });
});
