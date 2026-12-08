import { AttendanceWorkspace } from "@/components/features/attendance-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { requireEmployeePageAuth } from "@/lib/auth";

export default async function EmployeeAttendancePage() {
  const user = await requireEmployeePageAuth();
  return (
    <AppShell
      user={user}
      title="My Attendance & Work Hours"
      subtitle="Track working periods separately from your website sign-in history"
    >
      <AttendanceWorkspace role="EMPLOYEE" actorDepartment={user.department} />
    </AppShell>
  );
}
