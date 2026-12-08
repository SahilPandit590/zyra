"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField, Input } from "@/components/ui/input";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmittedMessage(null);

    if (!email.trim()) {
      setError("Enter your work email address.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(
          payload?.error?.message ?? "Unable to process request right now."
        );
        return;
      }
      setSubmittedMessage(
        payload.message ??
          "If an active account matches that email, password reset instructions have been sent."
      );
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {submittedMessage ? (
        <div
          role="status"
          className="flex items-start gap-2 px-3 py-2.5 rounded-[6px] bg-[#ECFDF3] border border-[#BBF7D0] text-xs font-medium text-[#15803D]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{submittedMessage}</span>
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

      <FormField
        id="forgot-email"
        label="Work email"
        hint="We will send a single-use reset link if an active account matches."
        required
      >
        <Input
          id="forgot-email"
          type="email"
          autoComplete="email"
          placeholder="Enter your work email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={submitting}
        />
      </FormField>

      <Button
        type="submit"
        variant="primary"
        size="lg"
        loading={submitting}
        className="w-full"
      >
        {submitting ? "Sending instructions..." : "Send reset link"}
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
