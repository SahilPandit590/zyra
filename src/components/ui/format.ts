export const CLIENT_DEPARTMENT_LABELS: Record<string, string> = {
  TECHNICAL: "Technical",
  OPERATIONS: "Operations",
  PROJECT_MANAGEMENT: "Project Management",
  HUMAN_RESOURCES: "Human Resources",
  FINANCE: "Finance",
};

export const CLIENT_ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrator",
  TECHNICAL_MANAGER: "Technical Manager",
  OPERATIONS_MANAGER: "Operations Manager",
  PROJECT_MANAGER: "Project Manager",
  HUMAN_RESOURCE_MANAGER: "HR Manager",
  FINANCE_MANAGER: "Finance Manager",
  EMPLOYEE: "Employee",
};

export function formatOrgDateTime(
  value: string | Date | null | undefined,
  timeZone = "UTC"
): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZoneName: "short",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export function formatShortDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(date);
}

export function formatDurationCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}

export function formatHoursLabel(totalSeconds: number): string {
  const hours = totalSeconds / 3600;
  return `${hours.toFixed(1)} hrs`;
}
