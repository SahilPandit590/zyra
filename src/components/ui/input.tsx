import React from "react";
import { cn } from "@/lib/cn";

const BASE_CONTROL_CLASS =
  "w-full rounded-[6px] border border-[#E5E7EB] bg-white px-3 text-sm text-[#17202A] placeholder:text-[#9CA3AF] " +
  "focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] " +
  "disabled:bg-[#F3F4F6] disabled:text-[#667085] disabled:cursor-not-allowed transition-colors";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { hasError?: boolean }
>(({ className, hasError, ...props }, ref) => (
  <input
    ref={ref}
    aria-invalid={hasError || undefined}
    className={cn(
      BASE_CONTROL_CLASS,
      "h-9",
      hasError && "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20",
      className
    )}
    {...props}
  />
));
Input.displayName = "Input";

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & { hasError?: boolean }
>(({ className, hasError, children, ...props }, ref) => (
  <select
    ref={ref}
    aria-invalid={hasError || undefined}
    className={cn(
      BASE_CONTROL_CLASS,
      "h-9 pr-8",
      hasError && "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20",
      className
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = "Select";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { hasError?: boolean }
>(({ className, hasError, ...props }, ref) => (
  <textarea
    ref={ref}
    aria-invalid={hasError || undefined}
    className={cn(
      BASE_CONTROL_CLASS,
      "py-2 min-h-[88px]",
      hasError && "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20",
      className
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export function FormField({
  id,
  label,
  hint,
  error,
  required,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-[13px] font-medium text-[#17202A]"
      >
        {label}
        {required ? (
          <span className="text-[#DC2626] ml-0.5" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-xs text-[#DC2626]">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-[#667085]">{hint}</p>
      ) : null}
    </div>
  );
}
