import { UsersWorkspace } from "@/components/features/users-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { requireAdminPageAuth } from "@/lib/auth";

export default async function AdminEmployeesPage() {
  const user = await requireAdminPageAuth();
  return (
    <AppShell
      user={user}
      title="Employees"
      subtitle="Create employee accounts, assign departments, and manage activation status"
    >
      <UsersWorkspace mode="admin-employees" />
    </AppShell>
  );
}
