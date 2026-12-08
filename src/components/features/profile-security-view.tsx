"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, ColumnDef } from "@/components/ui/data-table";
import { EmployeeIdBadge } from "@/components/ui/employee-id-badge";
import {
  CLIENT_DEPARTMENT_LABELS,
  CLIENT_ROLE_LABELS,
  formatOrgDateTime,
} from "@/components/ui/format";
import { FormField, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

interface AuditLogRow {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  ipAddress: string | null;
  createdAt: string;
  actor: { id: string; name: string; email: string; role: string } | null;
}

export function ProfileSecurityView({
  user,
  orgTimezone,
  isAdmin,
}: {
  user: {
    employeeId?: string | null;
    name: string;
    email: string;
    role: string;
    department: string | null;
    jobTitle: string;
  };
  orgTimezone: string;
  isAdmin: boolean;
}) {
  const { pushToast } = useToast();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [saving, setSaving] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [auditTotal, setAuditTotal] = useState(0);
  const [loadingAudit, setLoadingAudit] = useState(isAdmin);

  const fetchAuditLogsData = useCallback(async () => {
    if (!isAdmin) return null;
    const res = await fetch(`/api/audit-logs?page=${auditPage}&pageSize=12`);
    const json = await res.json();
    if (!res.ok) return null;
    return json;
  }, [isAdmin, auditPage]);

  const loadAuditLogs = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingAudit(true);
    try {
      const json = await fetchAuditLogsData();
      if (json) {
        setAuditLogs(json.data ?? []);
        setAuditTotalPages(json.meta?.totalPages ?? 1);
        setAuditTotal(json.meta?.total ?? 0);
      }
    } finally {
      setLoadingAudit(false);
    }
  }, [isAdmin, fetchAuditLogsData]);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    fetchAuditLogsData()
      .then((json) => {
        if (cancelled) return;
        if (json) {
          setAuditLogs(json.data ?? []);
          setAuditTotalPages(json.meta?.totalPages ?? 1);
          setAuditTotal(json.meta?.total ?? 0);
        }
        setLoadingAudit(false);
      })
      .catch(() => {
        if (!cancelled) setLoadingAudit(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, fetchAuditLogsData]);

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      pushToast({ type: "error", title: "Passwords do not match." });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Password update failed.");
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      pushToast({
        type: "success",
        title: "Password updated",
        message: "Your new password is active.",
      });
      await loadAuditLogs();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Unable to update password",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  const auditColumns: ColumnDef<AuditLogRow>[] = [
    {
      key: "createdAt",
      header: `Timestamp (${orgTimezone})`,
      render: (l) => (
        <span className="text-xs text-[#667085] whitespace-nowrap">
          {formatOrgDateTime(l.createdAt, orgTimezone)}
        </span>
      ),
    },
    {
      key: "actor",
      header: "Actor",
      render: (l) =>
        l.actor ? (
          <div>
            <p className="text-xs font-medium text-[#17202A]">{l.actor.name}</p>
            <p className="text-[11px] text-[#667085]">{l.actor.email}</p>
          </div>
        ) : (
          <span className="text-xs text-[#667085]">System</span>
        ),
    },
    {
      key: "action",
      header: "Action",
      render: (l) => (
        <span className="inline-flex px-2 py-0.5 rounded-[6px] bg-[#F3F4F6] border border-[#E5E7EB] text-xs font-mono text-[#172B4D]">
          {l.action}
        </span>
      ),
    },
    {
      key: "target",
      header: "Target",
      render: (l) => (
        <span className="text-xs text-[#374151]">
          {l.targetType} {l.targetId ? `(${l.targetId.slice(0, 10)}…)` : ""}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Account Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {user.employeeId ? (
              <div className="flex items-center justify-between py-2 border-b border-[#E5E7EB]">
                <span className="text-[#667085]">Employee ID</span>
                <EmployeeIdBadge employeeId={user.employeeId} />
              </div>
            ) : null}
            <div className="flex justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#667085]">Full Name</span>
              <span className="font-medium text-[#17202A]">{user.name}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#667085]">Work Email</span>
              <span className="font-medium text-[#17202A]">{user.email}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#667085]">Role</span>
              <span className="font-medium text-[#172B4D]">
                {CLIENT_ROLE_LABELS[user.role] ?? user.role}
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#667085]">Department</span>
              <span className="font-medium text-[#17202A]">
                {user.department
                  ? CLIENT_DEPARTMENT_LABELS[user.department] ?? user.department
                  : "Organization"}
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#667085]">Job Title</span>
              <span className="font-medium text-[#17202A]">{user.jobTitle}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-[#667085]">Organization Timezone</span>
              <span className="font-medium text-[#17202A]">{orgTimezone}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Security &amp; Password</CardTitle>
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="text-xs text-[#2563EB] inline-flex items-center gap-1 cursor-pointer"
            >
              {showPasswords ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  Hide
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  Show
                </>
              )}
            </button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <FormField id="cur-pw" label="Current password" required>
                <Input
                  id="cur-pw"
                  type={showPasswords ? "text" : "password"}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </FormField>

              <FormField
                id="new-pw"
                label="New password"
                hint="At least 10 characters with uppercase, lowercase, number, and symbol."
                required
              >
                <Input
                  id="new-pw"
                  type={showPasswords ? "text" : "password"}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </FormField>

              <FormField id="conf-pw" label="Confirm new password" required>
                <Input
                  id="conf-pw"
                  type={showPasswords ? "text" : "password"}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </FormField>

              <Button type="submit" loading={saving}>
                Update Password
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {isAdmin ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#172B4D]" />
              <CardTitle>Administrative Audit Log</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              rows={auditLogs}
              columns={auditColumns}
              rowKey={(l) => l.id}
              loading={loadingAudit}
              emptyTitle="No audit entries yet"
              emptyDescription="Administrative actions will be logged here automatically."
              pagination={{
                page: auditPage,
                totalPages: auditTotalPages,
                total: auditTotal,
                onPageChange: setAuditPage,
              }}
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
