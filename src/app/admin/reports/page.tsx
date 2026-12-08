import { ReportsWorkspace } from "@/components/features/reports-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { requireAdminPageAuth } from "@/lib/auth";

export default async function AdminReportsPage() {
  const user = await requireAdminPageAuth();
  return (
    <AppShell
      user={user}
      title="Organization Reports"
      subtitle="Department task completion rates, overdue counts, and 30-day working hours"
    >
      <ReportsWorkspace role="ADMIN" />
    </AppShell>
  );
}
