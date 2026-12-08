import { UsersWorkspace } from "@/components/features/users-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { requireAdminPageAuth } from "@/lib/auth";

export default async function AdminManagersPage() {
  const user = await requireAdminPageAuth();
  return (
    <AppShell
      user={user}
      title="Managers"
      subtitle="Manage department leadership (one active manager permitted per department)"
    >
      <UsersWorkspace mode="admin-managers" />
    </AppShell>
  );
}
