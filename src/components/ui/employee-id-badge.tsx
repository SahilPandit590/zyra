"use client";

import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/cn";
import { useToast } from "@/components/ui/toast";

export function EmployeeIdBadge({
  employeeId,
  fallback = "—",
  compact = false,
  className,
}: {
  employeeId?: string | null;
  fallback?: string;
  compact?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const { pushToast } = useToast();

  if (!employeeId) {
    return (
      <span className={cn("text-xs text-[#9CA3AF]", className)}>{fallback}</span>
    );
  }

  async function handleCopy(e: React.MouseEvent<HTMLButtonElement>) {
    e.stopPropagation();
    if (!employeeId) return;
    try {
      await navigator.clipboard.writeText(employeeId);
      setCopied(true);
      pushToast({
        type: "success",
        title: "Employee ID copied",
        message: employeeId,
      });
      setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast({
        type: "info",
        title: "Employee ID",
        message: employeeId,
      });
    }
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[6px] border border-[#D5DCE6] bg-[#F8FAFC] font-mono text-[#172B4D]",
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs font-medium",
        className
      )}
    >
      <span className="select-all tracking-tight">{employeeId}</span>
      <button
        type="button"
        onClick={handleCopy}
        title={`Copy ${employeeId}`}
        aria-label={`Copy Employee ID ${employeeId}`}
        className="inline-flex items-center justify-center rounded p-0.5 text-[#667085] hover:bg-[#E5E7EB] hover:text-[#17202A] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1F3A5F] cursor-pointer"
      >
        {copied ? (
          <Check className="h-3 w-3 text-[#15803D]" aria-hidden="true" />
        ) : (
          <Copy className="h-3 w-3" aria-hidden="true" />
        )}
      </button>
    </span>
  );
}
