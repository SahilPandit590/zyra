import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { buildPageMetadata } from "@/lib/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Set Account Password",
  description:
    "Complete account activation or reset your password on Zyra Workforce.",
  path: "/reset-password",
});

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; mode?: string }>;
}) {
  const params = await searchParams;
  const token = params.token ?? "";
  const isInvite = params.mode === "invite";

  return (
    <AuthShell
      title="Set your password"
      subtitle="Choose a strong password for your Zyra Workforce account."
    >
      <ResetPasswordForm token={token} isInvite={isInvite} />
    </AuthShell>
  );
}
