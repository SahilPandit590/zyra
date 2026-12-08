import React from "react";
import { Inbox } from "lucide-react";

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-4 border border-dashed border-[#E5E7EB] rounded-[8px] bg-[#FAFAFB]">
      <div className="h-10 w-10 rounded-[6px] bg-white border border-[#E5E7EB] flex items-center justify-center text-[#667085] mb-3">
        {icon ?? <Inbox className="h-5 w-5" aria-hidden="true" />}
      </div>
      <h4 className="text-sm font-semibold text-[#17202A]">{title}</h4>
      <p className="mt-1 text-xs text-[#667085] max-w-sm">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
