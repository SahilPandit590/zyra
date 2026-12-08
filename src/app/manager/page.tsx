import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FolderKanban,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, StatCard } from "@/components/ui/card";
import { formatOrgDateTime, formatShortDate } from "@/components/ui/format";
import { requireManagerPageAuth } from "@/lib/auth";
import { getOrgTimezone } from "@/lib/constants";
import { getManagerOverviewData } from "@/services/dashboard-service";

export default async function ManagerOverviewPage() {
  const user = await requireManagerPageAuth();
  const data = await getManagerOverviewData(user);
  const orgTimezone = getOrgTimezone();

  return (
    <AppShell
      user={user}
      title={`${data.departmentLabel} Overview`}
      subtitle={`Department operations, staffing, and task tracking (${orgTimezone})`}
      actions={
        <>
          <Link
            href="/manager/employees"
            className="inline-flex items-center h-9 px-4 rounded-[6px] border border-[#E5E7EB] bg-white hover:bg-[#F7F8FA] text-sm font-medium text-[#17202A]"
          >
            View Employees
          </Link>
          <Link
            href="/manager/projects"
            className="inline-flex items-center h-9 px-4 rounded-[6px] border border-[#E5E7EB] bg-white hover:bg-[#F7F8FA] text-sm font-medium text-[#17202A]"
          >
            Create Project
          </Link>
          <Link
            href="/manager/tasks"
            className="inline-flex items-center h-9 px-4 rounded-[6px] bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-medium text-white"
          >
            Create &amp; Assign Task
          </Link>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard
          label="Department Employees"
          value={data.metrics.employeeCount}
          subtext={`${data.metrics.activeEmployeeCount} active`}
          icon={<Users className="h-4 w-4" />}
          tone="accent"
        />
        <StatCard
          label="Online Now"
          value={data.metrics.onlineEmployeeCount}
          subtext={`${data.metrics.activeWorkSessionsCount} active work timers`}
          icon={<Activity className="h-4 w-4" />}
          tone="success"
        />
        <StatCard
          label="Pending Tasks"
          value={data.metrics.pendingTasks}
          subtext={`${data.metrics.inProgressTasks} in progress`}
          icon={<Clock className="h-4 w-4" />}
          tone="warning"
        />
        <StatCard
          label="Completed Tasks"
          value={data.metrics.completedTasks}
          subtext={`${data.metrics.projectsCount} active projects`}
          icon={<CheckCircle2 className="h-4 w-4" />}
          tone="success"
        />
        <StatCard
          label="Overdue Tasks"
          value={data.metrics.overdueTasks}
          subtext="Requires follow-up"
          icon={<AlertTriangle className="h-4 w-4" />}
          tone={data.metrics.overdueTasks > 0 ? "danger" : "neutral"}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Active Department Tasks</CardTitle>
            <Link
              href="/manager/tasks"
              className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8]"
            >
              Manage tasks
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#E5E7EB] p-0">
            {data.upcomingTasks.length === 0 ? (
              <p className="p-5 text-xs text-[#667085]">
                No pending or in-progress tasks in {data.departmentLabel}.
              </p>
            ) : (
              data.upcomingTasks.map((task) => (
                <div
                  key={task.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#17202A] truncate">
                      {task.title}
                    </p>
                    <p className="text-[#667085] truncate">
                      {task.assignedTo.name} • Due {formatShortDate(task.deadline)}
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
            <CardTitle>Department Attendance</CardTitle>
            <Link
              href="/manager/attendance"
              className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8]"
            >
              Attendance &amp; history
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#E5E7EB] p-0">
            {data.attendanceSummary.length === 0 ? (
              <p className="p-5 text-xs text-[#667085]">
                No department sign-in records yet.
              </p>
            ) : (
              data.attendanceSummary.map((entry) => (
                <div
                  key={entry.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#17202A] truncate">
                      {entry.user.name}
                    </p>
                    <p className="text-[#667085]">
                      {formatOrgDateTime(entry.loginAt, orgTimezone)}
                    </p>
                  </div>
                  <StatusBadge status={entry.presence} />
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <FolderKanban className="h-4 w-4 text-[#172B4D]" />
            <CardTitle>Recent Department Activity</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="divide-y divide-[#E5E7EB] p-0">
          {data.recentActivity.length === 0 ? (
            <p className="p-5 text-xs text-[#667085]">
              No recent department task activity.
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
