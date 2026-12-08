import { ProfileSecurityView } from "@/components/features/profile-security-view";
import { AppShell } from "@/components/layout/app-shell";
import { requireEmployeePageAuth } from "@/lib/auth";
import { getOrgTimezone } from "@/lib/constants";

export default async function EmployeeProfilePage() {
  const user = await requireEmployeePageAuth();
  const orgTimezone = getOrgTimezone();

  return (
    <AppShell
      user={user}
      title="My Profile"
      subtitle="Your account details, reporting department, and password security"
    >
      <ProfileSecurityView
        user={user}
        orgTimezone={orgTimezone}
        isAdmin={false}
      />
    </AppShell>
  );
}
