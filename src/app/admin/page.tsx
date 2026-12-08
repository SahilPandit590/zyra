import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, StatCard } from "@/components/ui/card";
import {
  CLIENT_DEPARTMENT_LABELS,
  formatDurationCompact,
  formatOrgDateTime,
} from "@/components/ui/format";
import { requireAdminPageAuth } from "@/lib/auth";
import { getOrgTimezone } from "@/lib/constants";
import { getAdminOverviewData } from "@/services/dashboard-service";

export default async function AdminOverviewPage() {
  const user = await requireAdminPageAuth();
  const data = await getAdminOverviewData(user);
  const orgTimezone = getOrgTimezone();

  return (
    <AppShell
      user={user}
      title="Organization Overview"
      subtitle={`Enterprise workforce, task progress, and live operations (${orgTimezone})`}
      actions={
        <>
          <Link
            href="/admin/employees"
            className="inline-flex items-center h-9 px-4 rounded-[6px] border border-[#E5E7EB] bg-white hover:bg-[#F7F8FA] text-sm font-medium text-[#17202A]"
          >
            Manage Employees
          </Link>
          <Link
            href="/admin/tasks"
            className="inline-flex items-center h-9 px-4 rounded-[6px] bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-medium text-white"
          >
            Assign Task
          </Link>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard
          label="Total Employees"
          value={data.metrics.totalEmployees}
          subtext={`${data.metrics.activeEmployees} active`}
          icon={<Users className="h-4 w-4" />}
          tone="accent"
        />
        <StatCard
          label="Active Managers"
          value={data.metrics.totalManagers}
          subtext="Across 5 departments"
          icon={<ShieldCheck className="h-4 w-4" />}
          tone="neutral"
        />
        <StatCard
          label="Online Users"
          value={data.metrics.onlineUsers}
          subtext={`${data.metrics.activeWorkSessions} active work sessions`}
          icon={<Activity className="h-4 w-4" />}
          tone="success"
        />
        <StatCard
          label="Tasks In Progress"
          value={data.metrics.inProgressTasks}
          subtext={`${data.metrics.pendingTasks} pending • ${data.metrics.completedTasks} done`}
          icon={<CheckCircle2 className="h-4 w-4" />}
          tone="accent"
        />
        <StatCard
          label="Overdue Tasks"
          value={data.metrics.overdueTasks}
          subtext={`${data.metrics.totalTasks} total tasks`}
          icon={<AlertTriangle className="h-4 w-4" />}
          tone={data.metrics.overdueTasks > 0 ? "danger" : "neutral"}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Department Distribution &amp; Performance</CardTitle>
            <Link
              href="/admin/departments"
              className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8]"
            >
              View departments
            </Link>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#FAFAFB] text-xs font-semibold text-[#667085]">
                  <th className="px-4 py-2.5">Department</th>
                  <th className="px-4 py-2.5">Manager</th>
                  <th className="px-4 py-2.5">Employees</th>
                  <th className="px-4 py-2.5">Tasks (Done / Total)</th>
                  <th className="px-4 py-2.5">Overdue</th>
                  <th className="px-4 py-2.5">Completion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] text-sm">
                {data.departmentBreakdown.map((dept) => (
                  <tr key={dept.department} className="hover:bg-[#F9FAFB]">
                    <td className="px-4 py-3 font-medium text-[#17202A]">
                      {dept.label}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#374151]">
                      {dept.managerName}
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums">
                      {dept.activeEmployeeCount} / {dept.employeeCount}
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums">
                      {dept.completedTasks} / {dept.totalTasks}
                    </td>
                    <td className="px-4 py-3">
                      {dept.overdueTasks > 0 ? (
                        <StatusBadge
                          status="OVERDUE"
                          label={String(dept.overdueTasks)}
                        />
                      ) : (
                        <span className="text-xs text-[#667085]">0</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 w-28">
                        <div className="flex-1 h-1.5 bg-[#E5E7EB] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#2563EB]"
                            style={{ width: `${dept.completionRate}%` }}
                          />
                        </div>
                        <span className="text-xs text-[#667085] tabular-nums">
                          {dept.completionRate}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Active Work Sessions</CardTitle>
            <Link
              href="/admin/attendance"
              className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8]"
            >
              Attendance
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.activeWorkSessions.length === 0 ? (
              <p className="text-xs text-[#667085]">
                No employees currently running an active work timer.
              </p>
            ) : (
              data.activeWorkSessions.map((ws) => (
                <div
                  key={ws.id}
                  className="p-3 rounded-[6px] border border-[#E5E7EB] bg-[#FAFAFB] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#17202A] truncate">
                      {ws.user.name}
                    </p>
                    <p className="text-[11px] text-[#667085] truncate">
                      {ws.task?.title ?? "General work"}
                      {ws.user.department
                        ? ` • ${CLIENT_DEPARTMENT_LABELS[ws.user.department]}`
                        : ""}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] tabular-nums shrink-0">
                    <Clock className="h-3 w-3" />
                    {formatDurationCompact(ws.durationSeconds)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Recent Login &amp; Logout Events</CardTitle>
            <Link
              href="/admin/attendance"
              className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8]"
            >
              Full history
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#E5E7EB] p-0">
            {data.recentAttendance.length === 0 ? (
              <p className="p-5 text-xs text-[#667085]">
                No login/logout events recorded yet.
              </p>
            ) : (
              data.recentAttendance.map((entry) => (
                <div
                  key={entry.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#17202A] truncate">
                      {entry.user.name}
                    </p>
                    <p className="text-[#667085]">
                      Login: {formatOrgDateTime(entry.loginAt, orgTimezone)}
                    </p>
                  </div>
                  <StatusBadge status={entry.presence} />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Task Activity</CardTitle>
            <Link
              href="/admin/tasks"
              className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8]"
            >
              All tasks
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#E5E7EB] p-0">
            {data.recentTaskActivities.length === 0 ? (
              <p className="p-5 text-xs text-[#667085]">
                No recent task activity recorded.
              </p>
            ) : (
              data.recentTaskActivities.map((act) => (
                <div key={act.id} className="px-5 py-3 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#17202A] truncate">
                      {act.task.title}
                    </span>
                    <span className="text-[#667085] shrink-0">
                      {formatOrgDateTime(act.createdAt, orgTimezone)}
                    </span>
                  </div>
                  <p className="text-[#374151]">
                    <span className="font-medium">{act.user.name}:</span>{" "}
                    {act.message}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
