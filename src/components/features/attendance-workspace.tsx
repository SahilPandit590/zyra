"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Clock,
  Download,
  Play,
  RefreshCw,
  Search,
  Square,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, ColumnDef } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { EmployeeIdBadge } from "@/components/ui/employee-id-badge";
import {
  CLIENT_DEPARTMENT_LABELS,
  CLIENT_ROLE_LABELS,
  formatDurationCompact,
  formatHoursLabel,
  formatOrgDateTime,
} from "@/components/ui/format";
import { FormField, Input, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

interface PresenceRow {
  userId: string;
  employeeId: string | null;
  name: string;
  email: string;
  role: string;
  department: string | null;
  jobTitle: string;
  presence: string;
  lastLoginAt: string | null;
  lastSeenAt: string | null;
  activeWorkSession: {
    id: string;
    startedAt: string;
    task: { id: string; title: string } | null;
  } | null;
}

interface AttendanceHistoryRow {
  id: string;
  userId: string;
  loginAt: string;
  logoutAt: string | null;
  lastSeenAt: string;
  durationSeconds: number;
  isOpen: boolean;
  presence: string;
  user: {
    id: string;
    employeeId: string | null;
    name: string;
    email: string;
    role: string;
    department: string | null;
    isActive: boolean;
  };
}

interface WorkSessionRow {
  id: string;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
  notes: string | null;
  user: {
    id: string;
    employeeId: string | null;
    name: string;
    email: string;
    department: string | null;
  };
  task: { id: string; title: string; status: string } | null;
}

interface EmployeeTaskOption {
  id: string;
  title: string;
  status: string;
}

export function AttendanceWorkspace({
  role,
  actorDepartment,
}: {
  role: "ADMIN" | "MANAGER" | "EMPLOYEE";
  actorDepartment: string | null;
}) {
  const { pushToast } = useToast();

  const [orgTimezone, setOrgTimezone] = useState("UTC");
  const [presenceBoard, setPresenceBoard] = useState<PresenceRow[]>([]);
  const [historyRows, setHistoryRows] = useState<AttendanceHistoryRow[]>([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [loadingAttendance, setLoadingAttendance] = useState(true);

  // Filters for Login & Logout History
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState(
    role === "MANAGER" && actorDepartment ? actorDepartment : ""
  );
  const [statusFilter, setStatusFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  // Work Sessions state
  const [workSessions, setWorkSessions] = useState<WorkSessionRow[]>([]);
  const [workPage, setWorkPage] = useState(1);
  const [workTotalPages, setWorkTotalPages] = useState(1);
  const [workTotal, setWorkTotal] = useState(0);
  const [activeWorkSession, setActiveWorkSession] =
    useState<WorkSessionRow | null>(null);
  const [totalWorkSeconds30d, setTotalWorkSeconds30d] = useState(0);
  const [loadingWork, setLoadingWork] = useState(true);

  // Start / End work modal
  const [startWorkOpen, setStartWorkOpen] = useState(false);
  const [endWorkOpen, setEndWorkOpen] = useState(false);
  const [workTasks, setWorkTasks] = useState<EmployeeTaskOption[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState("");
  const [workNotes, setWorkNotes] = useState("");
  const [workSubmitting, setWorkSubmitting] = useState(false);

  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (!activeWorkSession) return;
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [activeWorkSession]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    params.set("page", String(historyPage));
    params.set("pageSize", "15");
    if (search.trim()) params.set("search", search.trim());
    if (role === "ADMIN" && departmentFilter) {
      params.set("department", departmentFilter);
    }
    if (statusFilter) params.set("status", statusFilter);
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    return params.toString();
  }, [historyPage, search, role, departmentFilter, statusFilter, fromDate, toDate]);

  const fetchAttendanceData = useCallback(async () => {
    const res = await fetch(`/api/attendance?${queryString}`);
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.error?.message ?? "Failed to load attendance.");
    }
    return json;
  }, [queryString]);

  const loadAttendance = useCallback(async () => {
    setLoadingAttendance(true);
    try {
      const json = await fetchAttendanceData();
      setOrgTimezone(json.orgTimezone ?? "UTC");
      setPresenceBoard(json.presenceBoard ?? []);
      setHistoryRows(json.history?.data ?? []);
      setHistoryTotalPages(json.history?.meta?.totalPages ?? 1);
      setHistoryTotal(json.history?.meta?.total ?? 0);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Unable to load attendance",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoadingAttendance(false);
    }
  }, [fetchAttendanceData, pushToast]);

  const fetchWorkSessionsData = useCallback(async () => {
    const params = new URLSearchParams();
    params.set("page", String(workPage));
    params.set("pageSize", "10");
    if (role === "ADMIN" && departmentFilter) {
      params.set("department", departmentFilter);
    }

    const res = await fetch(`/api/work-sessions?${params.toString()}`);
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.error?.message ?? "Failed to load work sessions.");
    }
    return json;
  }, [workPage, role, departmentFilter]);

  const loadWorkSessions = useCallback(async () => {
    setLoadingWork(true);
    try {
      const json = await fetchWorkSessionsData();
      setWorkSessions(json.data ?? []);
      setActiveWorkSession(json.activeSession ?? null);
      setTotalWorkSeconds30d(json.summary?.totalSeconds30d ?? 0);
      setWorkTotalPages(json.meta?.totalPages ?? 1);
      setWorkTotal(json.meta?.total ?? 0);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Unable to load work sessions",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoadingWork(false);
    }
  }, [fetchWorkSessionsData, pushToast]);

  useEffect(() => {
    let cancelled = false;
    fetchAttendanceData()
      .then((json) => {
        if (cancelled) return;
        setOrgTimezone(json.orgTimezone ?? "UTC");
        setPresenceBoard(json.presenceBoard ?? []);
        setHistoryRows(json.history?.data ?? []);
        setHistoryTotalPages(json.history?.meta?.totalPages ?? 1);
        setHistoryTotal(json.history?.meta?.total ?? 0);
        setLoadingAttendance(false);
      })
      .catch((err) => {
        if (cancelled) return;
        pushToast({
          type: "error",
          title: "Unable to load attendance",
          message: err instanceof Error ? err.message : undefined,
        });
        setLoadingAttendance(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchAttendanceData, pushToast]);

  useEffect(() => {
    let cancelled = false;
    fetchWorkSessionsData()
      .then((json) => {
        if (cancelled) return;
        setWorkSessions(json.data ?? []);
        setActiveWorkSession(json.activeSession ?? null);
        setTotalWorkSeconds30d(json.summary?.totalSeconds30d ?? 0);
        setWorkTotalPages(json.meta?.totalPages ?? 1);
        setWorkTotal(json.meta?.total ?? 0);
        setLoadingWork(false);
      })
      .catch((err) => {
        if (cancelled) return;
        pushToast({
          type: "error",
          title: "Unable to load work sessions",
          message: err instanceof Error ? err.message : undefined,
        });
        setLoadingWork(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchWorkSessionsData, pushToast]);

  async function openStartWorkModal() {
    setSelectedTaskId("");
    setWorkNotes("");
    try {
      const res = await fetch("/api/tasks?pageSize=50");
      const json = await res.json();
      if (res.ok) {
        setWorkTasks(
          (json.data ?? []).filter(
            (t: EmployeeTaskOption) => t.status !== "COMPLETED"
          )
        );
      }
    } catch {
      setWorkTasks([]);
    }
    setStartWorkOpen(true);
  }

  async function handleStartWork(e: React.FormEvent) {
    e.preventDefault();
    setWorkSubmitting(true);
    try {
      const res = await fetch("/api/work-sessions/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId: selectedTaskId || null,
          notes: workNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Could not start work session.");
      }
      pushToast({ type: "success", title: "Work session started" });
      setStartWorkOpen(false);
      await Promise.all([loadWorkSessions(), loadAttendance()]);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to start work",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setWorkSubmitting(false);
    }
  }

  async function handleEndWork(e: React.FormEvent) {
    e.preventDefault();
    setWorkSubmitting(true);
    try {
      const res = await fetch("/api/work-sessions/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notes: workNotes.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Could not end work session.");
      }
      pushToast({
        type: "success",
        title: "Work session ended",
        message: `Recorded ${formatDurationCompact(json.workSession.durationSeconds)}.`,
      });
      setEndWorkOpen(false);
      setWorkNotes("");
      await Promise.all([loadWorkSessions(), loadAttendance()]);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to end work",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setWorkSubmitting(false);
    }
  }

  const activeElapsedSeconds = activeWorkSession
    ? Math.max(
        0,
        Math.floor(
          (nowTick - new Date(activeWorkSession.startedAt).getTime()) / 1000
        )
      )
    : 0;

  const historyColumns: ColumnDef<AttendanceHistoryRow>[] = [
    {
      key: "user",
      header: "Employee",
      sortValue: (r) => r.user.name.toLowerCase(),
      render: (r) => (
        <div className="space-y-1">
          <p className="font-medium text-[#17202A]">{r.user.name}</p>
          <p className="text-xs text-[#667085]">{r.user.email}</p>
          {r.user.employeeId ? (
            <EmployeeIdBadge employeeId={r.user.employeeId} compact />
          ) : null}
        </div>
      ),
    },
    {
      key: "department",
      header: "Department",
      sortValue: (r) => r.user.department ?? "",
      render: (r) =>
        r.user.department
          ? (CLIENT_DEPARTMENT_LABELS[r.user.department] ?? r.user.department)
          : "Organization",
    },
    {
      key: "loginAt",
      header: `Login (${orgTimezone})`,
      sortValue: (r) => r.loginAt,
      render: (r) => (
        <span className="text-xs text-[#17202A] whitespace-nowrap">
          {formatOrgDateTime(r.loginAt, orgTimezone)}
        </span>
      ),
    },
    {
      key: "logoutAt",
      header: `Logout (${orgTimezone})`,
      sortValue: (r) => r.logoutAt ?? "",
      render: (r) =>
        r.logoutAt ? (
          <span className="text-xs text-[#374151] whitespace-nowrap">
            {formatOrgDateTime(r.logoutAt, orgTimezone)}
          </span>
        ) : (
          <StatusBadge status="OPEN" />
        ),
    },
    {
      key: "duration",
      header: "Duration",
      sortValue: (r) => r.durationSeconds,
      render: (r) => (
        <span className="text-xs font-medium text-[#17202A] tabular-nums">
          {formatDurationCompact(r.durationSeconds)}
        </span>
      ),
    },
    {
      key: "presence",
      header: "Presence",
      sortValue: (r) => r.presence,
      render: (r) => <StatusBadge status={r.presence} />,
    },
  ];

  const workColumns: ColumnDef<WorkSessionRow>[] = [
    ...(role !== "EMPLOYEE"
      ? [
          {
            key: "employee",
            header: "Employee",
            render: (w: WorkSessionRow) => (
              <div>
                <p className="font-medium text-[#17202A]">{w.user.name}</p>
                <p className="text-xs text-[#667085]">
                  {w.user.department
                    ? CLIENT_DEPARTMENT_LABELS[w.user.department]
                    : "Organization"}
                </p>
              </div>
            ),
          },
        ]
      : []),
    {
      key: "task",
      header: "Associated Task",
      render: (w) =>
        w.task ? (
          <span className="text-xs font-medium text-[#172B4D]">
            {w.task.title}
          </span>
        ) : (
          <span className="text-xs text-[#667085]">General work</span>
        ),
    },
    {
      key: "startedAt",
      header: `Started (${orgTimezone})`,
      render: (w) => (
        <span className="text-xs text-[#17202A] whitespace-nowrap">
          {formatOrgDateTime(w.startedAt, orgTimezone)}
        </span>
      ),
    },
    {
      key: "endedAt",
      header: `Ended (${orgTimezone})`,
      render: (w) =>
        w.endedAt ? (
          <span className="text-xs text-[#374151] whitespace-nowrap">
            {formatOrgDateTime(w.endedAt, orgTimezone)}
          </span>
        ) : (
          <StatusBadge status="IN_PROGRESS" label="Working now" />
        ),
    },
    {
      key: "duration",
      header: "Duration",
      render: (w) => (
        <span className="text-xs font-medium tabular-nums">
          {formatDurationCompact(w.durationSeconds)}
        </span>
      ),
    },
    {
      key: "notes",
      header: "Notes",
      render: (w) => (
        <span className="text-xs text-[#667085] line-clamp-1 max-w-xs">
          {w.notes || "—"}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Work Session Tracker Banner */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Work Tracking (Separate from Website Attendance)</CardTitle>
            <p className="text-xs text-[#667085] mt-0.5">
              30-day logged work time:{" "}
              <span className="font-semibold text-[#17202A]">
                {formatHoursLabel(totalWorkSeconds30d)}
              </span>{" "}
              • Display timezone:{" "}
              <span className="font-semibold text-[#17202A]">{orgTimezone}</span>
            </p>
          </div>
          {role === "EMPLOYEE" ? (
            activeWorkSession ? (
              <Button
                variant="danger"
                onClick={() => {
                  setWorkNotes(activeWorkSession.notes ?? "");
                  setEndWorkOpen(true);
                }}
              >
                <Square className="h-3.5 w-3.5" />
                End Work ({formatDurationCompact(activeElapsedSeconds)})
              </Button>
            ) : (
              <Button onClick={openStartWorkModal}>
                <Play className="h-3.5 w-3.5" />
                Start Work
              </Button>
            )
          ) : null}
        </CardHeader>
        {activeWorkSession ? (
          <CardContent className="bg-[#EFF6FF]/60 flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex items-center gap-2 text-xs text-[#172B4D]">
              <Clock className="h-4 w-4 text-[#2563EB]" />
              <span>
                Active work session started at{" "}
                <strong>
                  {formatOrgDateTime(activeWorkSession.startedAt, orgTimezone)}
                </strong>
                {activeWorkSession.task
                  ? ` on "${activeWorkSession.task.title}"`
                  : ""}
              </span>
            </div>
            <span className="text-sm font-semibold text-[#172B4D] tabular-nums">
              {formatDurationCompact(activeElapsedSeconds)}
            </span>
          </CardContent>
        ) : null}
      </Card>

      {/* Live Presence Board (Admin & Manager) */}
      {role !== "EMPLOYEE" ? (
        <Card>
          <CardHeader>
            <CardTitle>
              Current Website Presence ({presenceBoard.length} active accounts)
            </CardTitle>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                loadAttendance();
                loadWorkSessions();
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </CardHeader>
          <CardContent>
            {presenceBoard.length === 0 ? (
              <p className="text-xs text-[#667085]">
                No active accounts in scope.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {presenceBoard.map((member) => (
                  <div
                    key={member.userId}
                    className="p-3 rounded-[6px] border border-[#E5E7EB] bg-[#FAFAFB] flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#17202A] truncate">
                        {member.name}
                      </p>
                      {member.employeeId ? (
                        <div className="mt-1">
                          <EmployeeIdBadge employeeId={member.employeeId} compact />
                        </div>
                      ) : null}
                      <p className="text-xs text-[#667085] truncate">
                        {CLIENT_ROLE_LABELS[member.role] ?? member.role}
                        {member.department
                          ? ` • ${CLIENT_DEPARTMENT_LABELS[member.department]}`
                          : ""}
                      </p>
                      {member.activeWorkSession ? (
                        <p className="mt-1 text-[11px] font-medium text-[#2563EB] truncate">
                          Working:{" "}
                          {member.activeWorkSession.task?.title ?? "General work"}
                        </p>
                      ) : null}
                    </div>
                    <StatusBadge status={member.presence} />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* Login & Logout History */}
      <div className="space-y-3">
        <Card className="p-4">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#17202A]">
                Login &amp; Logout History
              </h2>
              <a
                href={`/api/attendance/export?${queryString}`}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[6px] border border-[#E5E7EB] bg-white hover:bg-[#F7F8FA] text-xs font-medium text-[#17202A]"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {role !== "EMPLOYEE" ? (
                <div className="relative">
                  <Search className="h-4 w-4 text-[#667085] absolute left-3 top-2.5" />
                  <Input
                    placeholder="Name, Employee ID, or email..."
                    value={search}
                    onChange={(e) => {
                      setHistoryPage(1);
                      setSearch(e.target.value);
                    }}
                    className="pl-9"
                  />
                </div>
              ) : null}

              {role === "ADMIN" ? (
                <Select
                  aria-label="Filter attendance by department"
                  value={departmentFilter}
                  onChange={(e) => {
                    setHistoryPage(1);
                    setWorkPage(1);
                    setDepartmentFilter(e.target.value);
                  }}
                >
                  <option value="">All Departments</option>
                  {Object.entries(CLIENT_DEPARTMENT_LABELS).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </Select>
              ) : null}

              <Select
                aria-label="Filter attendance by status"
                value={statusFilter}
                onChange={(e) => {
                  setHistoryPage(1);
                  setStatusFilter(e.target.value);
                }}
              >
                <option value="">All Session States</option>
                <option value="ACTIVE">Open Sessions</option>
                <option value="CLOSED">Signed Out</option>
                <option value="ONLINE">Online Now</option>
                <option value="RECENTLY_ACTIVE">Recently Active</option>
                <option value="OFFLINE">Offline</option>
              </Select>

              <Input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => {
                  setHistoryPage(1);
                  setFromDate(e.target.value);
                }}
              />

              <Input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => {
                  setHistoryPage(1);
                  setToDate(e.target.value);
                }}
              />
            </div>
          </div>
        </Card>

        <DataTable
          rows={historyRows}
          columns={historyColumns}
          rowKey={(r) => r.id}
          loading={loadingAttendance}
          emptyTitle="No login/logout records found"
          emptyDescription="Authentication session history will appear here after sign-in."
          pagination={{
            page: historyPage,
            totalPages: historyTotalPages,
            total: historyTotal,
            onPageChange: setHistoryPage,
          }}
        />
      </div>

      {/* Work Sessions Log */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-[#17202A]">
          Recorded Work Sessions
        </h2>
        <DataTable
          rows={workSessions}
          columns={workColumns}
          rowKey={(w) => w.id}
          loading={loadingWork}
          emptyTitle="No work sessions recorded"
          emptyDescription="Work periods tracked via Start Work / End Work appear here separately from login events."
          pagination={{
            page: workPage,
            totalPages: workTotalPages,
            total: workTotal,
            onPageChange: setWorkPage,
          }}
        />
      </div>

      {/* Start Work Dialog */}
      <Dialog
        open={startWorkOpen}
        onClose={() => setStartWorkOpen(false)}
        title="Start Work Session"
        description="Track an active working period optionally linked to one of your assigned tasks."
      >
        <form onSubmit={handleStartWork} className="space-y-4">
          <FormField id="work-task" label="Associated task (optional)">
            <Select
              id="work-task"
              value={selectedTaskId}
              onChange={(e) => setSelectedTaskId(e.target.value)}
            >
              <option value="">General work (no specific task)</option>
              {workTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField id="work-notes" label="Session notes (optional)">
            <Textarea
              id="work-notes"
              value={workNotes}
              onChange={(e) => setWorkNotes(e.target.value)}
              placeholder="What are you focusing on in this session?"
            />
          </FormField>

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setStartWorkOpen(false)}
              disabled={workSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" loading={workSubmitting}>
              Start Work
            </Button>
          </div>
        </form>
      </Dialog>

      {/* End Work Dialog */}
      <Dialog
        open={endWorkOpen}
        onClose={() => setEndWorkOpen(false)}
        title="End Active Work Session"
        description="Finalize your current working period and record total elapsed duration."
      >
        <form onSubmit={handleEndWork} className="space-y-4">
          <FormField id="end-work-notes" label="Summary notes (optional)">
            <Textarea
              id="end-work-notes"
              value={workNotes}
              onChange={(e) => setWorkNotes(e.target.value)}
              placeholder="Summarize progress completed..."
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setEndWorkOpen(false)}
              disabled={workSubmitting}
            >
              Keep Working
            </Button>
            <Button type="submit" variant="danger" loading={workSubmitting}>
              End Work Session
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
