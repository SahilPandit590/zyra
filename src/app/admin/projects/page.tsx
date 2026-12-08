import { ProjectsWorkspace } from "@/components/features/projects-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { requireAdminPageAuth } from "@/lib/auth";

export default async function AdminProjectsPage() {
  const user = await requireAdminPageAuth();
  return (
    <AppShell
      user={user}
      title="Projects"
      subtitle="Create and oversee department projects, team memberships, and delivery progress"
    >
      <ProjectsWorkspace role="ADMIN" actorDepartment={null} />
    </AppShell>
  );
}
