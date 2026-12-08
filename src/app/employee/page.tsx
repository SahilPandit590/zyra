import Link from "next/link";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  FolderKanban,
  ListTodo,
} from "lucide-react";
import { EmployeeOverviewWorkControl } from "@/components/features/employee-overview-actions";
import { AppShell } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, StatCard } from "@/components/ui/card";
import { EmployeeIdBadge } from "@/components/ui/employee-id-badge";
import {
  formatHoursLabel,
  formatOrgDateTime,
  formatShortDate,
} from "@/components/ui/format";
import { requireEmployeePageAuth } from "@/lib/auth";
import { getOrgTimezone } from "@/lib/constants";
import { getEmployeeOverviewData } from "@/services/dashboard-service";

export default async function EmployeeOverviewPage() {
  const user = await requireEmployeePageAuth();
  const data = await getEmployeeOverviewData(user);
  const orgTimezone = getOrgTimezone();
  const todayLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: orgTimezone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date());

  return (
    <AppShell
      user={user}
      title={`Welcome back, ${user.name.split(" ")[0]}`}
      subtitle={`${todayLabel} • ${user.jobTitle}`}
      actions={
        <EmployeeOverviewWorkControl
          initialActiveSession={
            data.activeWorkSession
              ? {
                  id: data.activeWorkSession.id,
                  startedAt: data.activeWorkSession.startedAt.toISOString(),
                  task: data.activeWorkSession.task,
                }
              : null
          }
        />
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#E5E7EB] bg-white px-4 py-3">
        <div className="text-xs text-[#667085]">
          <span className="font-medium text-[#17202A]">Account Reference</span>
          <span className="mx-2 text-[#D1D5DB]">•</span>
          <span>{user.email}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-[#667085]">Employee ID:</span>
          <EmployeeIdBadge employeeId={user.employeeId} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Assigned Tasks"
          value={data.metrics.assignedTotal}
          subtext={`${data.metrics.pendingCount} pending`}
          icon={<ListTodo className="h-4 w-4" />}
          tone="accent"
        />
        <StatCard
          label="In Progress"
          value={data.metrics.inProgressCount}
          subtext={`${data.metrics.overdueCount} overdue`}
          icon={<CalendarClock className="h-4 w-4" />}
          tone={data.metrics.overdueCount > 0 ? "danger" : "warning"}
        />
        <StatCard
          label="Completed Tasks"
          value={data.metrics.completedCount}
          subtext={`${data.metrics.projectCount} assigned projects`}
          icon={<CheckCircle2 className="h-4 w-4" />}
          tone="success"
        />
        <StatCard
          label="Hours Logged (7 Days)"
          value={formatHoursLabel(data.metrics.weeklyWorkSeconds)}
          subtext={data.activeWorkSession ? "Work timer running" : "Timer idle"}
          icon={<Clock className="h-4 w-4" />}
          tone="neutral"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Upcoming Deadlines</CardTitle>
            <Link
              href="/employee/tasks"
              className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8]"
            >
              Open My Tasks
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#E5E7EB] p-0">
            {data.upcomingDeadlines.length === 0 ? (
              <p className="p-5 text-xs text-[#667085]">
                All assigned tasks are completed.
              </p>
            ) : (
              data.upcomingDeadlines.map((task) => (
                <div
                  key={task.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#17202A] truncate">
                      {task.title}
                    </p>
                    <p className="text-[#667085] truncate">
                      Due {formatShortDate(task.deadline)}
                      {task.project ? ` • ${task.project.name}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <StatusBadge status={task.priority} />
                    <StatusBadge status={task.status} />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <FolderKanban className="h-4 w-4 text-[#172B4D]" />
              <CardTitle>My Projects</CardTitle>
            </div>
            <Link
              href="/employee/projects"
              className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8]"
            >
              View all
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.projects.length === 0 ? (
              <p className="text-xs text-[#667085]">
                No project memberships assigned yet.
              </p>
            ) : (
              data.projects.map((proj) => (
                <div
                  key={proj.id}
                  className="p-3 rounded-[6px] border border-[#E5E7EB] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#17202A] truncate">
                      {proj.name}
                    </p>
                    <StatusBadge status={proj.status} />
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 bg-[#E5E7EB] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#2563EB]"
                        style={{ width: `${proj.progressPercent}%` }}
                      />
                    </div>
                    <span className="text-[11px] text-[#667085] tabular-nums">
                      {proj.progressPercent}%
                    </span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Task Activity</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[#E5E7EB] p-0">
          {data.recentActivity.length === 0 ? (
            <p className="p-5 text-xs text-[#667085]">
              No recent activity on your tasks.
            </p>
          ) : (
            data.recentActivity.map((act) => (
              <div key={act.id} className="px-5 py-3 text-xs space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#17202A]">
                    {act.task.title}
                  </span>
                  <span className="text-[#667085]">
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
    </AppShell>
  );
}
