import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { getCurrentAuth } from "@/lib/auth";
import { getDashboardPathForRole } from "@/lib/constants";
import { buildPageMetadata } from "@/lib/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Employee Portal Sign In",
  description:
    "Sign in to the Zyra Solutions Employee Management and Department-Based Work Tracking Portal.",
  path: "/login",
});

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ signedOut?: string }>;
}) {
  const auth = await getCurrentAuth();
  if (auth) {
    redirect(getDashboardPathForRole(auth.user.role));
  }
  const params = await searchParams;

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to your workspace.">
      <LoginForm signedOut={params.signedOut === "1"} />
    </AuthShell>
  );
}
