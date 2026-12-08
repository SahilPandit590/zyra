import { TasksWorkspace } from "@/components/features/tasks-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { requireEmployeePageAuth } from "@/lib/auth";

export default async function EmployeeTasksPage() {
  const user = await requireEmployeePageAuth();
  return (
    <AppShell
      user={user}
      title="My Tasks"
      subtitle="Update progress, add comments, and log work directly on your assigned tasks"
    >
      <TasksWorkspace role="EMPLOYEE" actorDepartment={user.department} />
    </AppShell>
  );
}
