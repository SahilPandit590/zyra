import { ProfileSecurityView } from "@/components/features/profile-security-view";
import { AppShell } from "@/components/layout/app-shell";
import { requireAdminPageAuth } from "@/lib/auth";
import { getOrgTimezone } from "@/lib/constants";

export default async function AdminSettingsPage() {
  const user = await requireAdminPageAuth();
  const orgTimezone = getOrgTimezone();

  return (
    <AppShell
      user={user}
      title="Settings & Audit Log"
      subtitle="Administrator security controls, organization timezone, and audit trail"
    >
      <ProfileSecurityView
        user={user}
        orgTimezone={orgTimezone}
        isAdmin={true}
      />
    </AppShell>
  );
}
