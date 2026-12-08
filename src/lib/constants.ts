import { Department, UserRole } from "@prisma/client";

export const DEPARTMENTS: readonly Department[] = [
  Department.TECHNICAL,
  Department.OPERATIONS,
  Department.PROJECT_MANAGEMENT,
  Department.HUMAN_RESOURCES,
  Department.FINANCE,
] as const;

export const DEPARTMENT_LABELS: Record<Department, string> = {
  TECHNICAL: "Technical",
  OPERATIONS: "Operations",
  PROJECT_MANAGEMENT: "Project Management",
  HUMAN_RESOURCES: "Human Resources",
  FINANCE: "Finance",
};

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Administrator",
  TECHNICAL_MANAGER: "Technical Manager",
  OPERATIONS_MANAGER: "Operations Manager",
  PROJECT_MANAGER: "Project Manager",
  HUMAN_RESOURCE_MANAGER: "HR Manager",
  FINANCE_MANAGER: "Finance Manager",
  EMPLOYEE: "Employee",
};

export const MANAGER_ROLE_TO_DEPARTMENT = {
  TECHNICAL_MANAGER: Department.TECHNICAL,
  OPERATIONS_MANAGER: Department.OPERATIONS,
  PROJECT_MANAGER: Department.PROJECT_MANAGEMENT,
  HUMAN_RESOURCE_MANAGER: Department.HUMAN_RESOURCES,
  FINANCE_MANAGER: Department.FINANCE,
} as const satisfies Record<
  Exclude<UserRole, "ADMIN" | "EMPLOYEE">,
  Department
>;

export type ManagerRole = keyof typeof MANAGER_ROLE_TO_DEPARTMENT;

export const DEPARTMENT_TO_MANAGER_ROLE: Record<Department, ManagerRole> = {
  TECHNICAL: UserRole.TECHNICAL_MANAGER,
  OPERATIONS: UserRole.OPERATIONS_MANAGER,
  PROJECT_MANAGEMENT: UserRole.PROJECT_MANAGER,
  HUMAN_RESOURCES: UserRole.HUMAN_RESOURCE_MANAGER,
  FINANCE: UserRole.FINANCE_MANAGER,
};

export const MANAGER_ROLES: readonly ManagerRole[] = [
  UserRole.TECHNICAL_MANAGER,
  UserRole.OPERATIONS_MANAGER,
  UserRole.PROJECT_MANAGER,
  UserRole.HUMAN_RESOURCE_MANAGER,
  UserRole.FINANCE_MANAGER,
] as const;

export function isManagerRole(role: UserRole): role is ManagerRole {
  return role in MANAGER_ROLE_TO_DEPARTMENT;
}

export function getDepartmentForManagerRole(role: ManagerRole): Department {
  return MANAGER_ROLE_TO_DEPARTMENT[role];
}

export function getManagerRoleForDepartment(
  department: Department
): ManagerRole {
  return DEPARTMENT_TO_MANAGER_ROLE[department];
}

/**
 * Validates that role and department satisfy organizational hierarchy rules:
 * - ADMIN must not belong to a department (department === null)
 * - Department managers must belong strictly to their mapped department
 * - EMPLOYEE must belong to a non-null department
 */
export function validateRoleDepartmentCombination(
  role: UserRole,
  department: Department | null | undefined
): { valid: true } | { valid: false; reason: string } {
  if (role === UserRole.ADMIN) {
    if (department !== null && department !== undefined) {
      return {
        valid: false,
        reason: "ADMIN accounts must not be assigned to a department.",
      };
    }
    return { valid: true };
  }

  if (!department) {
    return {
      valid: false,
      reason: "A department is required for managers and employees.",
    };
  }

  if (isManagerRole(role)) {
    const expectedDepartment = getDepartmentForManagerRole(role);
    if (department !== expectedDepartment) {
      return {
        valid: false,
        reason: `${ROLE_LABELS[role]} must belong to the ${DEPARTMENT_LABELS[expectedDepartment]} department.`,
      };
    }
  }

  return { valid: true };
}

export function getDashboardPathForRole(role: UserRole): string {
  if (role === UserRole.ADMIN) {
    return "/admin";
  }
  if (isManagerRole(role)) {
    return "/manager";
  }
  return "/employee";
}

export type AttendancePresenceStatus =
  | "ONLINE"
  | "RECENTLY_ACTIVE"
  | "OFFLINE";

function readPositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getAttendanceThresholdsMs(): {
  onlineMs: number;
  recentMs: number;
} {
  const onlineMinutes = readPositiveIntEnv(
    "ATTENDANCE_ONLINE_THRESHOLD_MINUTES",
    2
  );
  const recentMinutes = Math.max(
    onlineMinutes + 1,
    readPositiveIntEnv("ATTENDANCE_RECENT_THRESHOLD_MINUTES", 15)
  );
  return {
    onlineMs: onlineMinutes * 60_000,
    recentMs: recentMinutes * 60_000,
  };
}

/**
 * Distinguishes Online, Recently Active, and Offline without trusting logoutAt === null alone.
 */
export function computeAttendancePresence(
  logoutAt: Date | null,
  lastSeenAt: Date | null,
  now: Date = new Date()
): AttendancePresenceStatus {
  if (logoutAt !== null || lastSeenAt === null) {
    return "OFFLINE";
  }
  const elapsedMs = Math.max(0, now.getTime() - lastSeenAt.getTime());
  const { onlineMs, recentMs } = getAttendanceThresholdsMs();
  if (elapsedMs <= onlineMs) {
    return "ONLINE";
  }
  if (elapsedMs <= recentMs) {
    return "RECENTLY_ACTIVE";
  }
  return "OFFLINE";
}

export const SESSION_COOKIE_NAME = "zyra_session";

export function getSessionDurationMs(rememberMe: boolean): number {
  if (rememberMe) {
    const days = readPositiveIntEnv("SESSION_REMEMBER_TTL_DAYS", 14);
    return days * 24 * 60 * 60 * 1000;
  }
  const hours = readPositiveIntEnv("SESSION_TTL_HOURS", 12);
  return hours * 60 * 60 * 1000;
}

export function getOrgTimezone(): string {
  const configured = process.env.ORG_TIMEZONE?.trim();
  if (!configured) {
    return "UTC";
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: configured }).format(new Date());
    return configured;
  } catch {
    return "UTC";
  }
}

export function formatTimestampInOrgTimezone(
  dateInput: Date | string | null | undefined,
  timeZone: string = getOrgTimezone()
): string {
  if (!dateInput) {
    return "—";
  }
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZoneName: "short",
  }).format(date);
}

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}
