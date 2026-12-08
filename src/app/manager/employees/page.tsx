import { UsersWorkspace } from "@/components/features/users-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { requireManagerPageAuth } from "@/lib/auth";

export default async function ManagerEmployeesPage() {
  const user = await requireManagerPageAuth();
  return (
    <AppShell
      user={user}
      title="My Employees"
      subtitle="Active team members reporting within your department"
    >
      <UsersWorkspace
        mode="manager-employees"
        actorDepartment={user.department}
      />
    </AppShell>
  );
}
