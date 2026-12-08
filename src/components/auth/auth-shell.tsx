import React from "react";

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[400px] space-y-6">
        <div className="flex items-center justify-center gap-2.5">
          <div className="h-8 w-8 rounded-[6px] bg-[#172B4D] text-white flex items-center justify-center font-semibold text-base">
            Z
          </div>
          <span className="text-lg font-semibold text-[#172B4D] tracking-tight">
            Zyra Workforce
          </span>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-[8px] shadow-[0_1px_3px_rgba(16,24,40,0.06)] p-6 sm:p-7">
          <div className="mb-5">
            <h1 className="text-xl font-semibold text-[#17202A] tracking-tight">
              {title}
            </h1>
            <p className="mt-1 text-sm text-[#667085]">{subtitle}</p>
          </div>
          {children}
        </div>

        <p className="text-center text-xs text-[#667085]">
          Internal Enterprise Operations &amp; Workforce Platform
        </p>
      </div>
    </div>
  );
}
