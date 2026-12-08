"use client";

import React, { useCallback, useEffect, useState } from "react";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, ColumnDef } from "@/components/ui/data-table";
import { EmployeeIdBadge } from "@/components/ui/employee-id-badge";
import { CLIENT_DEPARTMENT_LABELS } from "@/components/ui/format";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

interface DepartmentSummary {
  department: string;
  label: string;
  employeeCount: number;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  completionRate: number;
  totalWorkHours30d: number;
}

interface EmployeeReportRow {
  userId: string;
  employeeId: string | null;
  name: string;
  email: string;
  department: string;
  jobTitle: string;
  isActive: boolean;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  workHours30d: number;
}

export function ReportsWorkspace({
  role,
}: {
  role: "ADMIN" | "MANAGER";
}) {
  const { pushToast } = useToast();
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [departments, setDepartments] = useState<DepartmentSummary[]>([]);
  const [employees, setEmployees] = useState<EmployeeReportRow[]>([]);

  const fetchReports = useCallback(async () => {
    const params = new URLSearchParams();
    if (role === "ADMIN" && departmentFilter) {
      params.set("department", departmentFilter);
    }
    const res = await fetch(`/api/reports?${params.toString()}`);
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.error?.message ?? "Failed to load reports.");
    }
    return {
      departments: (json.departmentSummaries ?? []) as DepartmentSummary[],
      employees: (json.employeeStats ?? []) as EmployeeReportRow[],
    };
  }, [role, departmentFilter]);

  useEffect(() => {
    let cancelled = false;
    fetchReports()
      .then((res) => {
        if (cancelled) return;
        setDepartments(res.departments);
        setEmployees(res.employees);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        pushToast({
          type: "error",
          title: "Unable to load reports",
          message: err instanceof Error ? err.message : undefined,
        });
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchReports, pushToast]);

  const deptColumns: ColumnDef<DepartmentSummary>[] = [
    {
      key: "label",
      header: "Department",
      sortValue: (d) => d.label,
      render: (d) => <span className="font-medium">{d.label}</span>,
    },
    {
      key: "employees",
      header: "Employees",
      sortValue: (d) => d.employeeCount,
      render: (d) => d.employeeCount,
    },
    {
      key: "tasks",
      header: "Tasks (Done / Total)",
      render: (d) => `${d.completedTasks} / ${d.totalTasks}`,
    },
    {
      key: "overdue",
      header: "Overdue",
      sortValue: (d) => d.overdueTasks,
      render: (d) =>
        d.overdueTasks > 0 ? (
          <StatusBadge status="OVERDUE" label={String(d.overdueTasks)} />
        ) : (
          <span className="text-xs text-[#667085]">0</span>
        ),
    },
    {
      key: "completion",
      header: "Completion Rate",
      sortValue: (d) => d.completionRate,
      render: (d) => (
        <div className="w-32 flex items-center gap-2">
          <div className="flex-1 h-1.5 bg-[#E5E7EB] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#15803D]"
              style={{ width: `${d.completionRate}%` }}
            />
          </div>
          <span className="text-xs tabular-nums">{d.completionRate}%</span>
        </div>
      ),
    },
    {
      key: "hours",
      header: "Work Hours (30d)",
      sortValue: (d) => d.totalWorkHours30d,
      render: (d) => `${d.totalWorkHours30d} hrs`,
    },
  ];

  const empColumns: ColumnDef<EmployeeReportRow>[] = [
    {
      key: "employeeId",
      header: "Employee ID",
      sortValue: (e) => e.employeeId ?? "",
      render: (e) => (
        <EmployeeIdBadge employeeId={e.employeeId} compact />
      ),
    },
    {
      key: "name",
      header: "Employee",
      sortValue: (e) => e.name.toLowerCase(),
      render: (e) => (
        <div>
          <p className="font-medium text-[#17202A]">{e.name}</p>
          <p className="text-xs text-[#667085]">{e.jobTitle}</p>
        </div>
      ),
    },
    {
      key: "dept",
      header: "Department",
      render: (e) => CLIENT_DEPARTMENT_LABELS[e.department] ?? e.department,
    },
    {
      key: "status",
      header: "Account",
      render: (e) => (
        <StatusBadge status={e.isActive ? "ACTIVE" : "INACTIVE"} />
      ),
    },
    {
      key: "tasks",
      header: "Completed / Total Tasks",
      render: (e) => `${e.completedTasks} / ${e.totalTasks}`,
    },
    {
      key: "overdue",
      header: "Overdue",
      sortValue: (e) => e.overdueTasks,
      render: (e) =>
        e.overdueTasks > 0 ? (
          <StatusBadge status="OVERDUE" label={String(e.overdueTasks)} />
        ) : (
          <span className="text-xs text-[#667085]">0</span>
        ),
    },
    {
      key: "hours",
      header: "Hours Worked (30d)",
      sortValue: (e) => e.workHours30d,
      render: (e) => `${e.workHours30d} hrs`,
    },
  ];

  return (
    <div className="space-y-6">
      {role === "ADMIN" ? (
        <Card className="p-4 flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-[#17202A]">
            Filter report scope
          </p>
          <Select
            aria-label="Filter report by department"
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="w-52"
          >
            <option value="">All Departments</option>
            {Object.entries(CLIENT_DEPARTMENT_LABELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Department Performance Summary</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            rows={departments}
            columns={deptColumns}
            rowKey={(d) => d.department}
            loading={loading}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Employee Productivity &amp; Logged Hours (30 Days)</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            rows={employees}
            columns={empColumns}
            rowKey={(e) => e.userId}
            loading={loading}
            emptyTitle="No employees in selected scope"
            emptyDescription="Employee task and working-hour metrics appear once employees are assigned."
          />
        </CardContent>
      </Card>
    </div>
  );
}
