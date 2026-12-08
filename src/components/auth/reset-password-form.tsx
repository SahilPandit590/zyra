"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField, Input } from "@/components/ui/input";

export function ResetPasswordForm({
  token,
  isInvite,
}: {
  token: string;
  isInvite: boolean;
}) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  if (!token) {
    return (
      <div className="space-y-4">
        <div
          role="alert"
          className="flex items-start gap-2 px-3 py-2.5 rounded-[6px] bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            This password link is missing or invalid. Request a new password
            reset link or contact your administrator.
          </span>
        </div>
        <Link
          href="/forgot-password"
          className="inline-flex items-center justify-center w-full h-9 rounded-[6px] bg-[#2563EB] text-white text-sm font-medium hover:bg-[#1D4ED8]"
        >
          Request a new link
        </Link>
      </div>
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password, confirmPassword }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(
          payload?.error?.message ??
            "This link is invalid or expired. Request a new one."
        );
        return;
      }
      setCompleted(true);
    } catch {
      setError("Network error while updating password.");
    } finally {
      setSubmitting(false);
    }
  }

  if (completed) {
    return (
      <div className="space-y-4">
        <div
          role="status"
          className="flex items-start gap-2 px-3 py-2.5 rounded-[6px] bg-[#ECFDF3] border border-[#BBF7D0] text-xs font-medium text-[#15803D]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            {isInvite
              ? "Your account is active and your password has been saved."
              : "Your password has been updated. All previous sessions have been signed out."}
          </span>
        </div>
        <Link
          href="/login"
          className="inline-flex items-center justify-center w-full h-9 rounded-[6px] bg-[#2563EB] text-white text-sm font-medium hover:bg-[#1D4ED8]"
        >
          Continue to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 px-3 py-2.5 rounded-[6px] bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : null}

      <FormField id="new-password" label="New password" required>
        <div className="relative">
          <Input
            id="new-password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Create a strong password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
            className="pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword((p) => !p)}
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

      <FormField id="confirm-password" label="Confirm password" required>
        <div className="relative">
          <Input
            id="confirm-password"
            type={showConfirm ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Re-enter your password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            disabled={submitting}
            className="pr-10"
          />
          <button
            type="button"
            onClick={() => setShowConfirm((p) => !p)}
            aria-label={showConfirm ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 px-2.5 flex items-center text-[#667085] hover:text-[#17202A] cursor-pointer"
          >
            {showConfirm ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        </div>
      </FormField>

      <div className="p-3 rounded-[6px] bg-[#F7F8FA] border border-[#E5E7EB] text-xs text-[#667085] space-y-1">
        <p className="font-medium text-[#17202A]">Password requirements:</p>
        <ul className="list-disc pl-4 space-y-0.5">
          <li>At least 10 characters long</li>
          <li>Includes uppercase and lowercase letters</li>
          <li>Includes at least one number and one special character</li>
        </ul>
      </div>

      <Button
        type="submit"
        variant="primary"
        size="lg"
        loading={submitting}
        className="w-full"
      >
        {submitting
          ? "Saving password..."
          : isInvite
            ? "Activate account"
            : "Update password"}
      </Button>

      <div className="pt-1 text-center">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#667085] hover:text-[#17202A]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Return to sign in</span>
        </Link>
      </div>
    </form>
  );
}
