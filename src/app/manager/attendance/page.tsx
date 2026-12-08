import { AttendanceWorkspace } from "@/components/features/attendance-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { requireManagerPageAuth } from "@/lib/auth";

export default async function ManagerAttendancePage() {
  const user = await requireManagerPageAuth();
  return (
    <AppShell
      user={user}
      title="Department Attendance"
      subtitle="Presence status, login/logout history, and active work sessions for your department"
    >
      <AttendanceWorkspace role="MANAGER" actorDepartment={user.department} />
    </AppShell>
  );
}
