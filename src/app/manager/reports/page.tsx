import { ReportsWorkspace } from "@/components/features/reports-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { requireManagerPageAuth } from "@/lib/auth";

export default async function ManagerReportsPage() {
  const user = await requireManagerPageAuth();
  return (
    <AppShell
      user={user}
      title="Department Reports"
      subtitle="Task completion metrics and 30-day working hours for your team"
    >
      <ReportsWorkspace role="MANAGER" />
    </AppShell>
  );
}
