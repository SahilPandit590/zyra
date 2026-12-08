import { ProjectsWorkspace } from "@/components/features/projects-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { requireManagerPageAuth } from "@/lib/auth";

export default async function ManagerProjectsPage() {
  const user = await requireManagerPageAuth();
  return (
    <AppShell
      user={user}
      title="Department Projects"
      subtitle="Manage projects and department team memberships"
    >
      <ProjectsWorkspace role="MANAGER" actorDepartment={user.department} />
    </AppShell>
  );
}
