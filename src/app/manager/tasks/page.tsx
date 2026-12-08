import { TasksWorkspace } from "@/components/features/tasks-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { requireManagerPageAuth } from "@/lib/auth";

export default async function ManagerTasksPage() {
  const user = await requireManagerPageAuth();
  return (
    <AppShell
      user={user}
      title="Department Tasks"
      subtitle="Create, assign, prioritize, and monitor tasks within your department"
    >
      <TasksWorkspace role="MANAGER" actorDepartment={user.department} />
    </AppShell>
  );
}
