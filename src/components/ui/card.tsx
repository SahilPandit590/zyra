import React from "react";
import { cn } from "@/lib/cn";

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "bg-white border border-[#E5E7EB] rounded-[8px] shadow-[0_1px_2px_rgba(16,24,40,0.04)]",
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-3",
        className
      )}
      {...props}
    />
  );
}

export function CardTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn("text-sm font-semibold text-[#17202A]", className)}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p className={cn("text-xs text-[#667085]", className)} {...props} />
  );
}

export function CardContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5", className)} {...props} />;
}

export function StatCard({
  label,
  value,
  subtext,
  icon,
  tone = "neutral",
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ReactNode;
  tone?: "neutral" | "accent" | "success" | "warning" | "danger";
}) {
  const iconToneClass =
    tone === "accent"
      ? "bg-[#EFF6FF] text-[#2563EB]"
      : tone === "success"
        ? "bg-[#ECFDF3] text-[#15803D]"
        : tone === "warning"
          ? "bg-[#FFFBEB] text-[#D97706]"
          : tone === "danger"
            ? "bg-[#FEF2F2] text-[#DC2626]"
            : "bg-[#F3F4F6] text-[#172B4D]";

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#667085] truncate">{label}</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#17202A] tracking-tight tabular-nums">
            {value}
          </p>
          {subtext ? (
            <p className="mt-1 text-xs text-[#667085] truncate">{subtext}</p>
          ) : null}
        </div>
        {icon ? (
          <div
            className={cn(
              "h-9 w-9 shrink-0 rounded-[6px] flex items-center justify-center",
              iconToneClass
            )}
            aria-hidden="true"
          >
            {icon}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
