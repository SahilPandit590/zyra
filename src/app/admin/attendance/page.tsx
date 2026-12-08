import { AttendanceWorkspace } from "@/components/features/attendance-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { requireAdminPageAuth } from "@/lib/auth";

export default async function AdminAttendancePage() {
  const user = await requireAdminPageAuth();
  return (
    <AppShell
      user={user}
      title="Attendance & Login History"
      subtitle="Organization-wide online presence, login/logout audit history, and active work sessions"
    >
      <AttendanceWorkspace role="ADMIN" actorDepartment={null} />
    </AppShell>
  );
}
