"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClass = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#17202A]/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="zyra-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={cn(
          "w-full bg-white border border-[#E5E7EB] rounded-[10px] shadow-lg overflow-hidden max-h-[90vh] flex flex-col",
          maxWidthClass
        )}
      >
        <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-start justify-between gap-4">
          <div>
            <h2
              id="zyra-dialog-title"
              className="text-base font-semibold text-[#17202A]"
            >
              {title}
            </h2>
            {description ? (
              <p className="mt-0.5 text-xs text-[#667085]">{description}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1 rounded-[6px] text-[#667085] hover:text-[#17202A] hover:bg-[#F3F4F6] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
