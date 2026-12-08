"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Search, UserPlus, Users } from "lucide-react";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, ColumnDef } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { CLIENT_DEPARTMENT_LABELS } from "@/components/ui/format";
import { FormField, Input, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

interface ProjectMemberItem {
  id: string;
  name: string;
  email: string;
  role: string;
  jobTitle: string;
}

interface ProjectItem {
  id: string;
  name: string;
  description: string | null;
  status: string;
  department: string;
  members: ProjectMemberItem[];
  progress: {
    totalTasks: number;
    completedTasks: number;
    inProgressTasks: number;
    progressPercent: number;
  };
}

interface DeptUserOption {
  id: string;
  name: string;
  email: string;
  role: string;
}

export function ProjectsWorkspace({
  role,
  actorDepartment,
}: {
  role: "ADMIN" | "MANAGER" | "EMPLOYEE";
  actorDepartment: string | null;
}) {
  const { pushToast } = useToast();
  const canManage = role === "ADMIN" || role === "MANAGER";

  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState(
    role === "MANAGER" && actorDepartment ? actorDepartment : ""
  );

  // Create project modal
  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deptUsers, setDeptUsers] = useState<DeptUserOption[]>([]);
  const [form, setForm] = useState({
    name: "",
    description: "",
    status: "PLANNING",
    department: actorDepartment ?? "TECHNICAL",
    memberIds: [] as string[],
  });

  // Manage project modal
  const [managingProject, setManagingProject] = useState<ProjectItem | null>(null);
  const [nextStatus, setNextStatus] = useState("ACTIVE");
  const [addMemberId, setAddMemberId] = useState("");

  const fetchProjectsData = useCallback(async () => {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", "15");
    if (search.trim()) params.set("search", search.trim());
    if (statusFilter) params.set("status", statusFilter);
    if (role === "ADMIN" && departmentFilter) {
      params.set("department", departmentFilter);
    }

    const res = await fetch(`/api/projects?${params.toString()}`);
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.error?.message ?? "Failed to load projects.");
    }
    return {
      rows: (json.data ?? []) as ProjectItem[],
      totalPages: json.meta?.totalPages ?? 1,
      total: json.meta?.total ?? 0,
    };
  }, [page, search, statusFilter, role, departmentFilter]);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchProjectsData();
      setProjects(result.rows);
      setTotalPages(result.totalPages);
      setTotal(result.total);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Unable to load projects",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [fetchProjectsData, pushToast]);

  useEffect(() => {
    let cancelled = false;
    fetchProjectsData()
      .then((result) => {
        if (cancelled) return;
        setProjects(result.rows);
        setTotalPages(result.totalPages);
        setTotal(result.total);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        pushToast({
          type: "error",
          title: "Unable to load projects",
          message: err instanceof Error ? err.message : undefined,
        });
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchProjectsData, pushToast]);

  async function loadDeptMembers(dept: string) {
    if (!canManage) return [];
    const res = await fetch(
      `/api/users?isActive=true&department=${dept}&pageSize=100`
    );
    const json = await res.json();
    const list: DeptUserOption[] = json.data ?? [];
    setDeptUsers(list);
    return list;
  }

  async function openCreate() {
    const initialDept = actorDepartment ?? "TECHNICAL";
    await loadDeptMembers(initialDept);
    setForm({
      name: "",
      description: "",
      status: "PLANNING",
      department: initialDept,
      memberIds: [],
    });
    setCreateOpen(true);
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Failed to create project.");
      }
      pushToast({
        type: "success",
        title: "Project created",
        message: `"${json.project.name}" is ready.`,
      });
      setCreateOpen(false);
      await loadProjects();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Project creation failed",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function openManageProject(project: ProjectItem) {
    setManagingProject(project);
    setNextStatus(project.status);
    if (canManage) {
      const list = await loadDeptMembers(project.department);
      const existingIds = new Set(project.members.map((m) => m.id));
      const candidate = list.find((u) => !existingIds.has(u.id));
      setAddMemberId(candidate?.id ?? "");
    }
  }

  async function handleUpdateStatus() {
    if (!managingProject) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/projects/${managingProject.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? "Update failed.");
      setManagingProject(json.project);
      pushToast({ type: "success", title: "Project status updated" });
      await loadProjects();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to update project",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddMember() {
    if (!managingProject || !addMemberId) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/projects/${managingProject.id}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: addMemberId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? "Failed to add member.");
      pushToast({ type: "success", title: "Member added to project" });
      await loadProjects();
      const updatedRes = await fetch(`/api/projects/${managingProject.id}`);
      const updatedJson = await updatedRes.json();
      if (updatedRes.ok) {
        setManagingProject(updatedJson.project);
      }
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to add member",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemoveMember(userId: string) {
    if (!managingProject) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/projects/${managingProject.id}/members`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json?.error?.message ?? "Failed to remove member.");
      }
      pushToast({ type: "success", title: "Member removed" });
      await loadProjects();
      const updatedRes = await fetch(`/api/projects/${managingProject.id}`);
      const updatedJson = await updatedRes.json();
      if (updatedRes.ok) {
        setManagingProject(updatedJson.project);
      }
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to remove member",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  }

  const columns: ColumnDef<ProjectItem>[] = [
    {
      key: "name",
      header: "Project",
      sortValue: (p) => p.name.toLowerCase(),
      render: (p) => (
        <div>
          <button
            type="button"
            onClick={() => openManageProject(p)}
            className="font-medium text-[#17202A] hover:text-[#2563EB] cursor-pointer text-left"
          >
            {p.name}
          </button>
          {p.description ? (
            <p className="text-xs text-[#667085] line-clamp-1 max-w-md">
              {p.description}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: "department",
      header: "Department",
      sortValue: (p) => p.department,
      render: (p) => CLIENT_DEPARTMENT_LABELS[p.department] ?? p.department,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (p) => p.status,
      render: (p) => <StatusBadge status={p.status} />,
    },
    {
      key: "members",
      header: "Members",
      render: (p) => (
        <span className="inline-flex items-center gap-1.5 text-xs text-[#374151]">
          <Users className="h-3.5 w-3.5 text-[#667085]" />
          {p.members.length}
        </span>
      ),
    },
    {
      key: "progress",
      header: "Progress",
      sortValue: (p) => p.progress.progressPercent,
      render: (p) => (
        <div className="w-36 space-y-1">
          <div className="flex justify-between text-[11px] text-[#667085]">
            <span>
              {p.progress.completedTasks}/{p.progress.totalTasks} tasks
            </span>
            <span>{p.progress.progressPercent}%</span>
          </div>
          <div className="h-1.5 w-full bg-[#E5E7EB] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#2563EB]"
              style={{ width: `${p.progress.progressPercent}%` }}
            />
          </div>
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (p) => (
        <Button
          size="sm"
          variant="outline"
          onClick={() => openManageProject(p)}
        >
          {canManage ? "Manage" : "Details"}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="h-4 w-4 text-[#667085] absolute left-3 top-2.5" />
              <Input
                placeholder="Search projects..."
                value={search}
                onChange={(e) => {
                  setPage(1);
                  setSearch(e.target.value);
                }}
                className="pl-9"
              />
            </div>

            {role === "ADMIN" ? (
              <Select
                aria-label="Filter by department"
                value={departmentFilter}
                onChange={(e) => {
                  setPage(1);
                  setDepartmentFilter(e.target.value);
                }}
                className="w-44"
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
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              className="w-36"
            >
              <option value="">All Statuses</option>
              <option value="PLANNING">Planning</option>
              <option value="ACTIVE">Active</option>
              <option value="ON_HOLD">On Hold</option>
              <option value="COMPLETED">Completed</option>
              <option value="ARCHIVED">Archived</option>
            </Select>
          </div>

          {canManage ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Create Project
            </Button>
          ) : null}
        </div>
      </Card>

      <DataTable
        rows={projects}
        columns={columns}
        rowKey={(p) => p.id}
        loading={loading}
        emptyTitle="No projects found"
        emptyDescription={
          canManage
            ? "Create a department project and assign team members."
            : "You are not currently assigned to any projects."
        }
        pagination={{
          page,
          totalPages,
          total,
          onPageChange: setPage,
        }}
      />

      {/* Create Project Modal */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Department Project"
        description="Members must belong to the project's department."
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <FormField id="proj-name" label="Project name" required>
            <Input
              id="proj-name"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Core Platform Modernization"
            />
          </FormField>

          <FormField id="proj-desc" label="Description">
            <Textarea
              id="proj-desc"
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
              placeholder="Scope, goals, and key milestones..."
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField id="proj-dept" label="Department" required>
              <Select
                id="proj-dept"
                value={form.department}
                disabled={role === "MANAGER"}
                onChange={async (e) => {
                  const dept = e.target.value;
                  await loadDeptMembers(dept);
                  setForm((f) => ({ ...f, department: dept, memberIds: [] }));
                }}
              >
                {Object.entries(CLIENT_DEPARTMENT_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField id="proj-status" label="Initial status" required>
              <Select
                id="proj-status"
                value={form.status}
                onChange={(e) =>
                  setForm((f) => ({ ...f, status: e.target.value }))
                }
              >
                <option value="PLANNING">Planning</option>
                <option value="ACTIVE">Active</option>
                <option value="ON_HOLD">On Hold</option>
              </Select>
            </FormField>
          </div>

          <div className="space-y-1.5">
            <p className="text-[13px] font-medium text-[#17202A]">
              Project members ({deptUsers.length} available)
            </p>
            <div className="max-h-40 overflow-y-auto border border-[#E5E7EB] rounded-[6px] divide-y divide-[#E5E7EB]">
              {deptUsers.length === 0 ? (
                <p className="p-3 text-xs text-[#667085]">
                  No active members found in this department yet.
                </p>
              ) : (
                deptUsers.map((u) => {
                  const checked = form.memberIds.includes(u.id);
                  return (
                    <label
                      key={u.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[#F9FAFB] cursor-pointer"
                    >
                      <span className="font-medium text-[#17202A]">
                        {u.name}{" "}
                        <span className="font-normal text-[#667085]">
                          ({u.email})
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setForm((f) => ({
                            ...f,
                            memberIds: e.target.checked
                              ? [...f.memberIds, u.id]
                              : f.memberIds.filter((id) => id !== u.id),
                          }));
                        }}
                        className="h-4 w-4 rounded border-[#D1D5DB] text-[#2563EB]"
                      />
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => setCreateOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Create Project
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Project Detail & Members Modal */}
      <Dialog
        open={Boolean(managingProject)}
        onClose={() => setManagingProject(null)}
        title={managingProject?.name ?? "Project"}
        description={
          managingProject
            ? `${CLIENT_DEPARTMENT_LABELS[managingProject.department] ?? managingProject.department} • ${managingProject.progress.progressPercent}% complete`
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        {managingProject ? (
          <div className="space-y-5">
            {managingProject.description ? (
              <p className="text-sm text-[#374151]">
                {managingProject.description}
              </p>
            ) : null}

            {canManage ? (
              <div className="flex flex-wrap items-end gap-2 p-3 rounded-[6px] bg-[#F7F8FA] border border-[#E5E7EB]">
                <div className="flex-1 min-w-[160px]">
                  <FormField id="manage-status" label="Project status">
                    <Select
                      id="manage-status"
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value)}
                    >
                      <option value="PLANNING">Planning</option>
                      <option value="ACTIVE">Active</option>
                      <option value="ON_HOLD">On Hold</option>
                      <option value="COMPLETED">Completed</option>
                      <option value="ARCHIVED">Archived</option>
                    </Select>
                  </FormField>
                </div>
                <Button
                  size="md"
                  loading={submitting}
                  onClick={handleUpdateStatus}
                >
                  Update Status
                </Button>
              </div>
            ) : (
              <div>
                <StatusBadge status={managingProject.status} />
              </div>
            )}

            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                Project Members ({managingProject.members.length})
              </h4>

              {canManage ? (
                <div className="flex items-center gap-2">
                  <Select
                    aria-label="Select member to add"
                    value={addMemberId}
                    onChange={(e) => setAddMemberId(e.target.value)}
                    className="flex-1"
                  >
                    <option value="">Select department member...</option>
                    {deptUsers
                      .filter(
                        (u) => !managingProject.members.some((m) => m.id === u.id)
                      )
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email})
                        </option>
                      ))}
                  </Select>
                  <Button
                    size="md"
                    variant="outline"
                    disabled={!addMemberId || submitting}
                    onClick={handleAddMember}
                  >
                    <UserPlus className="h-4 w-4" />
                    Add
                  </Button>
                </div>
              ) : null}

              <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-[6px]">
                {managingProject.members.length === 0 ? (
                  <p className="p-3 text-xs text-[#667085]">
                    No members assigned yet.
                  </p>
                ) : (
                  managingProject.members.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-medium text-[#17202A]">{m.name}</p>
                        <p className="text-[#667085]">
                          {m.jobTitle} • {m.email}
                        </p>
                      </div>
                      {canManage ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={submitting}
                          onClick={() => handleRemoveMember(m.id)}
                        >
                          Remove
                        </Button>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
