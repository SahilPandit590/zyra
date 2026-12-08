import { Building2 } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdminPageAuth } from "@/lib/auth";
import { listDepartmentsSummary } from "@/services/user-service";

export default async function AdminDepartmentsPage() {
  const user = await requireAdminPageAuth();
  const departments = await listDepartmentsSummary(user);

  return (
    <AppShell
      user={user}
      title="Departments"
      subtitle="Organizational hierarchy, assigned department managers, and staffing"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {departments.map((dept) => (
          <Card key={dept.department}>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#172B4D]" />
                <CardTitle>{dept.label}</CardTitle>
              </div>
              <StatusBadge
                status={dept.manager ? "ACTIVE" : "INACTIVE"}
                label={dept.manager ? "Manager Assigned" : "No Active Manager"}
              />
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div>
                <p className="text-xs text-[#667085]">Department Manager</p>
                {dept.manager ? (
                  <p className="font-medium text-[#17202A]">
                    {dept.manager.name}{" "}
                    <span className="text-xs font-normal text-[#667085]">
                      ({dept.manager.email})
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-[#D97706] font-medium">
                    Assign a manager in the Managers directory
                  </p>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E5E7EB] text-center">
                <div>
                  <p className="text-lg font-semibold text-[#17202A] tabular-nums">
                    {dept.activeEmployees}
                  </p>
                  <p className="text-[11px] text-[#667085]">Active Staff</p>
                </div>
                <div>
                  <p className="text-lg font-semibold text-[#17202A] tabular-nums">
                    {dept.projectCount}
                  </p>
                  <p className="text-[11px] text-[#667085]">Projects</p>
                </div>
                <div>
                  <p className="text-lg font-semibold text-[#17202A] tabular-nums">
                    {dept.completedTasks}/{dept.totalTasks}
                  </p>
                  <p className="text-[11px] text-[#667085]">Tasks Done</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </AppShell>
  );
}
