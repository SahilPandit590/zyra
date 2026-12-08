import { TasksWorkspace } from "@/components/features/tasks-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { requireAdminPageAuth } from "@/lib/auth";

export default async function AdminTasksPage() {
  const user = await requireAdminPageAuth();
  return (
    <AppShell
      user={user}
      title="Tasks"
      subtitle="Create, assign, filter, and monitor tasks across every department"
    >
      <TasksWorkspace role="ADMIN" actorDepartment={null} />
    </AppShell>
  );
}
