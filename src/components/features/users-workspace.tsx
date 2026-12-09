"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Eye, Mail, Plus, Search, Shield, UserCheck, UserX } from "lucide-react";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, ColumnDef } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { EmployeeIdBadge } from "@/components/ui/employee-id-badge";
import {
  CLIENT_DEPARTMENT_LABELS,
  CLIENT_ROLE_LABELS,
  formatShortDate,
} from "@/components/ui/format";
import { FormField, Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

interface UserItem {
  id: string;
  employeeId: string | null;
  name: string;
  email: string;
  role: string;
  department: string | null;
  jobTitle: string;
  managerId: string | null;
  isActive: boolean;
  passwordSetAt: string | null;
  createdAt: string;
  manager: { id: string; name: string; email: string } | null;
  _count: { directReports: number; assignedTasks: number };
  passwordResetTokens?: Array<{ expiresAt: string }>;
}

const MANAGER_ROLE_FOR_DEPT: Record<string, string> = {
  TECHNICAL: "TECHNICAL_MANAGER",
  OPERATIONS: "OPERATIONS_MANAGER",
  PROJECT_MANAGEMENT: "PROJECT_MANAGER",
  HUMAN_RESOURCES: "HUMAN_RESOURCE_MANAGER",
  FINANCE: "FINANCE_MANAGER",
};

const DEPT_FOR_MANAGER_ROLE: Record<string, string> = {
  TECHNICAL_MANAGER: "TECHNICAL",
  OPERATIONS_MANAGER: "OPERATIONS",
  PROJECT_MANAGER: "PROJECT_MANAGEMENT",
  HUMAN_RESOURCE_MANAGER: "HUMAN_RESOURCES",
  FINANCE_MANAGER: "FINANCE",
};

export function UsersWorkspace({
  mode,
  actorDepartment,
}: {
  mode: "admin-employees" | "admin-managers" | "manager-employees";
  actorDepartment?: string | null;
}) {
  const { pushToast } = useToast();
  const isAdmin = mode !== "manager-employees";
  const managersOnly = mode === "admin-managers";

  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState(
    actorDepartment ?? ""
  );
  const [statusFilter, setStatusFilter] = useState("");

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: "",
    email: "",
    role: managersOnly ? "TECHNICAL_MANAGER" : "EMPLOYEE",
    department: "TECHNICAL",
    jobTitle: "",
  });

  // Detail & edit modal state
  const [detailUser, setDetailUser] = useState<UserItem | null>(null);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editForm, setEditForm] = useState({
    name: "",
    jobTitle: "",
    department: "TECHNICAL",
  });

  // Deactivate/reactivate & resend-invite state
  const [statusTarget, setStatusTarget] = useState<UserItem | null>(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [resendingUserId, setResendingUserId] = useState<string | null>(null);

  const fetchUsersData = useCallback(async () => {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", "15");
    if (search.trim()) params.set("search", search.trim());
    if (isAdmin && departmentFilter) {
      params.set("department", departmentFilter);
    }
    if (statusFilter) params.set("isActive", statusFilter);
    if (!managersOnly && mode === "admin-employees") {
      params.set("role", "EMPLOYEE");
    }
    if (mode === "manager-employees") {
      params.set("role", "EMPLOYEE");
    }

    const res = await fetch(`/api/users?${params.toString()}`);
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.error?.message ?? "Failed to load users.");
    }

    let rows: UserItem[] = json.data ?? [];
    if (managersOnly) {
      rows = rows.filter((u) => u.role in DEPT_FOR_MANAGER_ROLE);
    }
    return {
      rows,
      totalPages: json.meta?.totalPages ?? 1,
      total: managersOnly ? rows.length : (json.meta?.total ?? rows.length),
    };
  }, [page, search, isAdmin, departmentFilter, statusFilter, managersOnly, mode]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchUsersData();
      setUsers(result.rows);
      setTotalPages(result.totalPages);
      setTotal(result.total);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Unable to load users",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [fetchUsersData, pushToast]);

  useEffect(() => {
    let cancelled = false;
    fetchUsersData()
      .then((result) => {
        if (cancelled) return;
        setUsers(result.rows);
        setTotalPages(result.totalPages);
        setTotal(result.total);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        pushToast({
          type: "error",
          title: "Unable to load users",
          message: err instanceof Error ? err.message : undefined,
        });
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchUsersData, pushToast]);

  function openCreateModal() {
    setCreateForm({
      name: "",
      email: "",
      role: managersOnly ? "TECHNICAL_MANAGER" : "EMPLOYEE",
      department: "TECHNICAL",
      jobTitle: "",
    });
    setCreateOpen(true);
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCreateSubmitting(true);
    try {
      const resolvedDepartment =
        createForm.role in DEPT_FOR_MANAGER_ROLE
          ? DEPT_FOR_MANAGER_ROLE[createForm.role]
          : createForm.department;

      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: createForm.name,
          email: createForm.email,
          role: createForm.role,
          department: resolvedDepartment,
          jobTitle: createForm.jobTitle,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Failed to create account.");
      }

      if (json.invitationEmailSent) {
        pushToast({
          type: "success",
          title: json.user.employeeId
            ? `Account created (${json.user.employeeId})`
            : "Account created",
          message: `Onboarding invitation sent to ${json.user.email}.`,
        });
      } else {
        pushToast({
          type: "error",
          title: "Account created — invite email not sent",
          message:
            json.invitationEmailError ??
            `Could not deliver invitation email to ${json.user.email}. Check email configuration and click Resend Invite.`,
        });
      }
      setCreateOpen(false);
      await loadUsers();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Creation failed",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setCreateSubmitting(false);
    }
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setEditSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        name: editForm.name,
        jobTitle: editForm.jobTitle,
      };
      if (editingUser.role === "EMPLOYEE") {
        payload.department = editForm.department;
      }

      const res = await fetch(`/api/users/${editingUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Update failed.");
      }
      pushToast({
        type: "success",
        title: "User updated",
        message: `${json.user.name} has been updated.`,
      });
      setEditingUser(null);
      await loadUsers();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Update failed",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setEditSubmitting(false);
    }
  }

  async function handleResendInvite(u: UserItem) {
    setResendingUserId(u.id);
    try {
      const res = await fetch(`/api/users/${u.id}/resend-invite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Failed to resend invitation.");
      }
      pushToast({
        type: "success",
        title: "Invitation sent",
        message:
          json.message ?? `Onboarding invitation sent to ${u.email}.`,
      });
    } catch (err) {
      pushToast({
        type: "error",
        title: "Unable to send invitation",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setResendingUserId(null);
    }
  }

  async function handleToggleActive() {
    if (!statusTarget) return;
    setStatusSubmitting(true);
    try {
      const nextActive = !statusTarget.isActive;
      const res = await fetch(`/api/users/${statusTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Status change failed.");
      }
      pushToast({
        type: "success",
        title: nextActive ? "Account reactivated" : "Account deactivated",
        message: `${statusTarget.name} is now ${nextActive ? "active" : "inactive"}.`,
      });
      setStatusTarget(null);
      await loadUsers();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Status update failed",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setStatusSubmitting(false);
    }
  }

  const columns: ColumnDef<UserItem>[] = [
    {
      key: "employeeId",
      header: "Employee ID",
      sortValue: (u) => u.employeeId ?? "",
      render: (u) => (
        <EmployeeIdBadge employeeId={u.employeeId} compact fallback="N/A" />
      ),
    },
    {
      key: "name",
      header: "Member",
      sortValue: (u) => u.name.toLowerCase(),
      render: (u) => (
        <div>
          <p className="font-medium text-[#17202A]">{u.name}</p>
          <p className="text-xs text-[#667085]">{u.email}</p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role & Title",
      sortValue: (u) => u.role,
      render: (u) => (
        <div>
          <p className="text-xs font-medium text-[#172B4D]">
            {CLIENT_ROLE_LABELS[u.role] ?? u.role}
          </p>
          <p className="text-xs text-[#667085]">{u.jobTitle}</p>
        </div>
      ),
    },
    {
      key: "department",
      header: "Department",
      sortValue: (u) => u.department ?? "",
      render: (u) =>
        u.department
          ? (CLIENT_DEPARTMENT_LABELS[u.department] ?? u.department)
          : "Organization",
    },
    {
      key: "manager",
      header: "Reports To",
      render: (u) =>
        u.manager ? (
          <span className="text-xs text-[#374151]">{u.manager.name}</span>
        ) : (
          <span className="text-xs text-[#9CA3AF]">Unassigned</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (u) => (u.isActive ? 1 : 0),
      render: (u) => {
        const activeInvite = u.passwordResetTokens?.[0];
        const hasValidActiveInvite = Boolean(
          activeInvite && new Date(activeInvite.expiresAt).getTime() > Date.now()
        );
        return (
          <div className="flex flex-col gap-1 items-start">
            <StatusBadge status={u.isActive ? "ACTIVE" : "INACTIVE"} />
            {!u.passwordSetAt ? (
              hasValidActiveInvite ? (
                <span
                  className="text-[11px] text-[#D97706]"
                  title="Invitation email delivered; awaiting user password setup."
                >
                  Pending invite
                </span>
              ) : (
                <span
                  className="text-[11px] font-medium text-[#DC2626]"
                  title="No active invitation email delivered or previous invite expired. Click Resend Invite after fixing email configuration."
                >
                  Invite not sent
                </span>
              )
            ) : null}
          </div>
        );
      },
    },
    {
      key: "createdAt",
      header: "Joined",
      sortValue: (u) => u.createdAt,
      render: (u) => (
        <span className="text-xs text-[#667085]">
          {formatShortDate(u.createdAt)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (u: UserItem) => (
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setDetailUser(u)}
          >
            <Eye className="h-3.5 w-3.5" />
            Details
          </Button>
          {isAdmin ? (
            <>
              {u.isActive && !u.passwordSetAt ? (
                <Button
                  size="sm"
                  variant="outline"
                  loading={resendingUserId === u.id}
                  onClick={() => handleResendInvite(u)}
                >
                  <Mail className="h-3.5 w-3.5" />
                  Resend Invite
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditingUser(u);
                  setEditForm({
                    name: u.name,
                    jobTitle: u.jobTitle,
                    department: u.department ?? "TECHNICAL",
                  });
                }}
              >
                Edit
              </Button>
              <Button
                size="sm"
                variant={u.isActive ? "ghost" : "outline"}
                onClick={() => setStatusTarget(u)}
              >
                {u.isActive ? (
                  <>
                    <UserX className="h-3.5 w-3.5 text-[#DC2626]" />
                    <span className="text-[#DC2626]">Deactivate</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="h-3.5 w-3.5 text-[#15803D]" />
                    <span className="text-[#15803D]">Activate</span>
                  </>
                )}
              </Button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px] max-w-xs">
              <Search className="h-4 w-4 text-[#667085] absolute left-3 top-2.5" />
              <Input
                placeholder="Search by name, Employee ID, email, or title..."
                value={search}
                onChange={(e) => {
                  setPage(1);
                  setSearch(e.target.value);
                }}
                className="pl-9"
              />
            </div>

            {isAdmin ? (
              <Select
                aria-label="Filter by department"
                value={departmentFilter}
                onChange={(e) => {
                  setPage(1);
                  setDepartmentFilter(e.target.value);
                }}
                className="w-48"
              >
                <option value="">All Departments</option>
                {Object.entries(CLIENT_DEPARTMENT_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Select>
            ) : null}

            <Select
              aria-label="Filter by account status"
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              className="w-36"
            >
              <option value="">All Statuses</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </Select>
          </div>

          {isAdmin ? (
            <Button onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              {managersOnly ? "Create Manager" : "Create User"}
            </Button>
          ) : null}
        </div>
      </Card>

      <DataTable
        rows={users}
        columns={columns}
        rowKey={(u) => u.id}
        loading={loading}
        emptyTitle={
          managersOnly ? "No department managers found" : "No team members found"
        }
        emptyDescription="Try clearing your search filters or create a new account."
        pagination={{
          page,
          totalPages,
          total,
          onPageChange: setPage,
        }}
      />

      {/* Create User Modal */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={managersOnly ? "Create Department Manager" : "Create User Account"}
        description="Accounts are created without public registration. An activation link is sent via email."
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <FormField id="create-name" label="Full name" required>
            <Input
              id="create-name"
              required
              value={createForm.name}
              onChange={(e) =>
                setCreateForm((f) => ({ ...f, name: e.target.value }))
              }
              placeholder="Jane Doe"
            />
          </FormField>

          <FormField id="create-email" label="Work email" required>
            <Input
              id="create-email"
              type="email"
              required
              value={createForm.email}
              onChange={(e) =>
                setCreateForm((f) => ({ ...f, email: e.target.value }))
              }
              placeholder="jane.doe@company.com"
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField id="create-role" label="Role" required>
              <Select
                id="create-role"
                value={createForm.role}
                onChange={(e) => {
                  const role = e.target.value;
                  setCreateForm((f) => ({
                    ...f,
                    role,
                    department:
                      DEPT_FOR_MANAGER_ROLE[role] ?? f.department,
                  }));
                }}
              >
                {!managersOnly ? (
                  <option value="EMPLOYEE">Employee</option>
                ) : null}
                {Object.entries(MANAGER_ROLE_FOR_DEPT).map(([dept, role]) => (
                  <option key={role} value={role}>
                    {CLIENT_ROLE_LABELS[role]} ({CLIENT_DEPARTMENT_LABELS[dept]})
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField id="create-department" label="Department" required>
              <Select
                id="create-department"
                value={
                  createForm.role in DEPT_FOR_MANAGER_ROLE
                    ? DEPT_FOR_MANAGER_ROLE[createForm.role]
                    : createForm.department
                }
                disabled={createForm.role in DEPT_FOR_MANAGER_ROLE}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, department: e.target.value }))
                }
              >
                {Object.entries(CLIENT_DEPARTMENT_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <FormField id="create-title" label="Job title" required>
            <Input
              id="create-title"
              required
              value={createForm.jobTitle}
              onChange={(e) =>
                setCreateForm((f) => ({ ...f, jobTitle: e.target.value }))
              }
              placeholder="Senior Software Engineer"
            />
          </FormField>

          <p className="text-xs text-[#667085] rounded-[6px] bg-[#F8FAFC] border border-[#E5E7EB] px-3 py-2">
            An immutable Employee ID (format <span className="font-mono font-medium text-[#172B4D]">FIRSTNAME-LASTNAME-0001</span>) will be generated automatically upon creation and included in the invitation email.
          </p>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => setCreateOpen(false)}
              disabled={createSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" loading={createSubmitting}>
              Create &amp; Send Invite
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Account Details Modal (Admin & Manager) */}
      <Dialog
        open={Boolean(detailUser)}
        onClose={() => setDetailUser(null)}
        title="Member Details"
        description={detailUser ? detailUser.email : undefined}
      >
        {detailUser ? (
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#667085]">Employee ID</span>
              <EmployeeIdBadge
                employeeId={detailUser.employeeId}
                fallback="Not assigned"
              />
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#667085]">Full Name</span>
              <span className="font-medium text-[#17202A]">{detailUser.name}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#667085]">Role</span>
              <span className="font-medium text-[#172B4D]">
                {CLIENT_ROLE_LABELS[detailUser.role] ?? detailUser.role}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#667085]">Department</span>
              <span className="font-medium text-[#17202A]">
                {detailUser.department
                  ? (CLIENT_DEPARTMENT_LABELS[detailUser.department] ??
                    detailUser.department)
                  : "Organization"}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#667085]">Job Title</span>
              <span className="font-medium text-[#17202A]">{detailUser.jobTitle}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#667085]">Reports To</span>
              <span className="font-medium text-[#17202A]">
                {detailUser.manager ? detailUser.manager.name : "Unassigned"}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#667085]">Status</span>
              <StatusBadge status={detailUser.isActive ? "ACTIVE" : "INACTIVE"} />
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-[#667085]">Joined</span>
              <span className="text-xs text-[#667085]">
                {formatShortDate(detailUser.createdAt)}
              </span>
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* Edit User Modal */}
      <Dialog
        open={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title="Edit Account Details"
        description={
          editingUser
            ? `${editingUser.email} (${CLIENT_ROLE_LABELS[editingUser.role]})`
            : undefined
        }
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          {editingUser?.employeeId ? (
            <div className="flex items-center justify-between gap-3 rounded-[6px] border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2.5">
              <div>
                <p className="text-xs font-medium text-[#172B4D]">Employee ID</p>
                <p className="text-[11px] text-[#667085]">
                  Permanent identifier (preserved if name changes)
                </p>
              </div>
              <EmployeeIdBadge employeeId={editingUser.employeeId} />
            </div>
          ) : null}
          <FormField id="edit-name" label="Full name" required>
            <Input
              id="edit-name"
              required
              value={editForm.name}
              onChange={(e) =>
                setEditForm((f) => ({ ...f, name: e.target.value }))
              }
            />
          </FormField>

          <FormField id="edit-title" label="Job title" required>
            <Input
              id="edit-title"
              required
              value={editForm.jobTitle}
              onChange={(e) =>
                setEditForm((f) => ({ ...f, jobTitle: e.target.value }))
              }
            />
          </FormField>

          {editingUser?.role === "EMPLOYEE" ? (
            <FormField
              id="edit-dept"
              label="Department"
              hint="Reassigning department automatically updates reporting manager."
            >
              <Select
                id="edit-dept"
                value={editForm.department}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, department: e.target.value }))
                }
              >
                {Object.entries(CLIENT_DEPARTMENT_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Select>
            </FormField>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => setEditingUser(null)}
              disabled={editSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" loading={editSubmitting}>
              Save Changes
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Confirm Deactivate / Reactivate */}
      <Dialog
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={
          statusTarget?.isActive
            ? "Deactivate Account"
            : "Reactivate Account"
        }
        description={
          statusTarget?.isActive
            ? `Deactivating ${statusTarget.name} immediately terminates active sessions and closes open attendance/work sessions.`
            : `Reactivating ${statusTarget?.name} allows them to sign in again.`
        }
      >
        <div className="space-y-4">
          {statusTarget?.isActive &&
          statusTarget.role in DEPT_FOR_MANAGER_ROLE ? (
            <div className="p-3 rounded-[6px] bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex items-start gap-2">
              <Shield className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Deactivating a department manager unlinks direct reports until a
                replacement manager is created or activated for that department.
              </span>
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setStatusTarget(null)}
              disabled={statusSubmitting}
            >
              Cancel
            </Button>
            <Button
              variant={statusTarget?.isActive ? "danger" : "primary"}
              loading={statusSubmitting}
              onClick={handleToggleActive}
            >
              {statusTarget?.isActive ? "Deactivate Account" : "Reactivate"}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
