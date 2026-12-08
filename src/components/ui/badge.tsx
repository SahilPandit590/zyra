import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  PauseCircle,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/cn";

type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-[#F3F4F6] text-[#374151] border-[#E5E7EB]",
  info: "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]",
  success: "bg-[#ECFDF3] text-[#15803D] border-[#BBF7D0]",
  warning: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
  danger: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]",
};

interface StatusConfig {
  label: string;
  tone: BadgeTone;
  icon: "check" | "clock" | "dot" | "alert" | "pause" | "x";
}

const STATUS_MAP: Record<string, StatusConfig> = {
  ACTIVE: { label: "Active", tone: "success", icon: "check" },
  INACTIVE: { label: "Inactive", tone: "neutral", icon: "x" },
  ONLINE: { label: "Online", tone: "success", icon: "dot" },
  RECENTLY_ACTIVE: { label: "Recently Active", tone: "warning", icon: "clock" },
  OFFLINE: { label: "Offline", tone: "neutral", icon: "dot" },
  OPEN: { label: "Active Session", tone: "info", icon: "clock" },
  CLOSED: { label: "Signed Out", tone: "neutral", icon: "check" },
  TODO: { label: "To Do", tone: "neutral", icon: "dot" },
  IN_PROGRESS: { label: "In Progress", tone: "info", icon: "clock" },
  BLOCKED: { label: "Blocked", tone: "danger", icon: "alert" },
  COMPLETED: { label: "Completed", tone: "success", icon: "check" },
  OVERDUE: { label: "Overdue", tone: "danger", icon: "alert" },
  LOW: { label: "Low", tone: "neutral", icon: "dot" },
  MEDIUM: { label: "Medium", tone: "info", icon: "dot" },
  HIGH: { label: "High", tone: "warning", icon: "alert" },
  URGENT: { label: "Urgent", tone: "danger", icon: "alert" },
  PLANNING: { label: "Planning", tone: "neutral", icon: "dot" },
  ON_HOLD: { label: "On Hold", tone: "warning", icon: "pause" },
  ARCHIVED: { label: "Archived", tone: "neutral", icon: "x" },
};

function renderBadgeIcon(icon: StatusConfig["icon"]) {
  const cls = "h-3 w-3 shrink-0";
  switch (icon) {
    case "check":
      return <CheckCircle2 className={cls} aria-hidden="true" />;
    case "clock":
      return <Clock className={cls} aria-hidden="true" />;
    case "alert":
      return <AlertTriangle className={cls} aria-hidden="true" />;
    case "pause":
      return <PauseCircle className={cls} aria-hidden="true" />;
    case "x":
      return <XCircle className={cls} aria-hidden="true" />;
    default:
      return <Circle className="h-2 w-2 fill-current shrink-0" aria-hidden="true" />;
  }
}

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: string;
  label?: string;
  className?: string;
}) {
  const cfg = STATUS_MAP[status] ?? {
    label: label ?? status,
    tone: "neutral" as BadgeTone,
    icon: "dot" as const,
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded-[6px] border whitespace-nowrap",
        TONE_CLASSES[cfg.tone],
        className
      )}
    >
      {renderBadgeIcon(cfg.icon)}
      <span>{label ?? cfg.label}</span>
    </span>
  );
}
