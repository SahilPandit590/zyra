import { ProjectsWorkspace } from "@/components/features/projects-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { requireEmployeePageAuth } from "@/lib/auth";

export default async function EmployeeProjectsPage() {
  const user = await requireEmployeePageAuth();
  return (
    <AppShell
      user={user}
      title="My Projects"
      subtitle="Projects you participate in and their current completion progress"
    >
      <ProjectsWorkspace role="EMPLOYEE" actorDepartment={user.department} />
    </AppShell>
  );
}
