"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField, Input } from "@/components/ui/input";

export function LoginForm({ signedOut }: { signedOut: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if ((!email.trim() && !employeeId.trim()) || !password) {
      setError("Enter your work email or Employee ID, along with your password.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim() || undefined,
          employeeId: employeeId.trim().toUpperCase() || undefined,
          password,
          rememberMe,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(
          payload?.error?.message ?? "Unable to sign in. Verify your credentials."
        );
        return;
      }

      router.push(payload.redirectTo ?? "/");
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {signedOut ? (
        <div
          role="status"
          className="flex items-center gap-2 px-3 py-2 rounded-[6px] bg-[#ECFDF3] border border-[#BBF7D0] text-xs font-medium text-[#15803D]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>You have been signed out.</span>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 px-3 py-2.5 rounded-[6px] bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : null}

      <FormField id="login-email" label="Work email">
        <Input
          id="login-email"
          type="email"
          autoComplete="email"
          placeholder="Enter your work email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={submitting}
          hasError={Boolean(error && !email.trim() && !employeeId.trim())}
        />
      </FormField>

      <FormField
        id="login-employee-id"
        label="Employee ID"
        hint="Sign in with your Employee ID (for all roles), work email, or both."
      >
        <Input
          id="login-employee-id"
          type="text"
          autoComplete="username"
          placeholder="e.g. SAHIL-PANDIT-0001"
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value.toUpperCase())}
          disabled={submitting}
          hasError={Boolean(error && !email.trim() && !employeeId.trim())}
          className="font-mono uppercase"
        />
      </FormField>

      <FormField id="login-password" label="Password" required>
        <div className="relative">
          <Input
            id="login-password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
            className="pr-10"
            hasError={Boolean(error && !password)}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 px-2.5 flex items-center text-[#667085] hover:text-[#17202A] cursor-pointer"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        </div>
      </FormField>

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <label className="inline-flex items-center gap-2 text-xs text-[#4B5563] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            disabled={submitting}
            className="h-4 w-4 rounded border-[#D1D5DB] text-[#2563EB] focus:ring-[#2563EB]"
          />
          <span>Remember me</span>
        </label>

        <Link
          href="/forgot-password"
          className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8]"
        >
          Forgot password?
        </Link>
      </div>

      <Button
        type="submit"
        variant="secondary"
        size="lg"
        loading={submitting}
        className="w-full"
      >
        {submitting ? "Signing in..." : "Sign in"}
      </Button>
    </form>
  );
}
