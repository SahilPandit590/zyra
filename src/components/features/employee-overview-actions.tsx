"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDurationCompact } from "@/components/ui/format";
import { useToast } from "@/components/ui/toast";

export function EmployeeOverviewWorkControl({
  initialActiveSession,
}: {
  initialActiveSession: {
    id: string;
    startedAt: string;
    task: { id: string; title: string } | null;
  } | null;
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [active, setActive] = useState(initialActiveSession);
  const [submitting, setSubmitting] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);

  const elapsed = active
    ? Math.max(0, Math.floor((nowTick - new Date(active.startedAt).getTime()) / 1000))
    : 0;

  async function handleToggle() {
    setSubmitting(true);
    try {
      if (active) {
        const res = await fetch("/api/work-sessions/end", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error?.message ?? "Failed to end work.");
        setActive(null);
        pushToast({
          type: "success",
          title: "Work session ended",
          message: `Recorded ${formatDurationCompact(json.workSession.durationSeconds)}.`,
        });
      } else {
        const res = await fetch("/api/work-sessions/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error?.message ?? "Failed to start work.");
        setActive({
          id: json.workSession.id,
          startedAt: json.workSession.startedAt,
          task: json.workSession.task ?? null,
        });
        pushToast({ type: "success", title: "Work session started" });
      }
      router.refresh();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Work control error",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      {active ? (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[#EFF6FF] border border-[#BFDBFE] text-xs font-semibold text-[#172B4D] tabular-nums">
          <Clock className="h-3.5 w-3.5 text-[#2563EB]" />
          {formatDurationCompact(elapsed)}
        </span>
      ) : null}
      <Button
        variant={active ? "danger" : "primary"}
        loading={submitting}
        onClick={handleToggle}
      >
        {active ? (
          <>
            <Square className="h-3.5 w-3.5" />
            End Work
          </>
        ) : (
          <>
            <Play className="h-3.5 w-3.5" />
            Start Work
          </>
        )}
      </Button>
    </div>
  );
}
