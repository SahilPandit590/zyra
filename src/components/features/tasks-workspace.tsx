"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Clock,
  MessageSquarePlus,
  Play,
  Plus,
  Search,
  Square,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, ColumnDef } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import {
  CLIENT_DEPARTMENT_LABELS,
  formatOrgDateTime,
  formatShortDate,
} from "@/components/ui/format";
import { FormField, Input, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

interface TaskItem {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  category: string;
  department: string;
  projectId: string | null;
  assignedToId: string;
  deadline: string;
  createdAt: string;
  project: { id: string; name: string } | null;
  assignedTo: { id: string; name: string; email: string; department: string | null };
  createdBy: { id: string; name: string; role: string };
  _count: { activities: number; workSessions: number };
}

interface TaskDetail extends TaskItem {
  activities: Array<{
    id: string;
    type: string;
    message: string;
    createdAt: string;
    user: { id: string; name: string; role: string };
  }>;
}

interface EmployeeOption {
  id: string;
  name: string;
  email: string;
  department: string | null;
}

interface ProjectOption {
  id: string;
  name: string;
  department: string;
}

export function TasksWorkspace({
  role,
  actorDepartment,
}: {
  role: "ADMIN" | "MANAGER" | "EMPLOYEE";
  actorDepartment: string | null;
}) {
  const { pushToast } = useToast();
  const canManage = role === "ADMIN" || role === "MANAGER";

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState(
    role === "MANAGER" && actorDepartment ? actorDepartment : ""
  );
  const [overdueOnly, setOverdueOnly] = useState(false);

  // Eligible employees & projects for task creation/editing
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);

  // Create/edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    title: "",
    description: "",
    department: actorDepartment ?? "TECHNICAL",
    category: "GENERAL",
    priority: "MEDIUM",
    assignedToId: "",
    projectId: "",
    deadline: "",
    status: "TODO",
  });

  // Task detail drawer/modal
  const [selectedTask, setSelectedTask] = useState<TaskDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commentSubmitting, setCommentSubmitting] = useState(false);

  // Active work session for employee quick-start/stop
  const [activeWorkTaskId, setActiveWorkTaskId] = useState<string | null>(null);

  const fetchTasksData = useCallback(async () => {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", "15");
    if (search.trim()) params.set("search", search.trim());
    if (statusFilter) params.set("status", statusFilter);
    if (priorityFilter) params.set("priority", priorityFilter);
    if (role === "ADMIN" && departmentFilter) {
      params.set("department", departmentFilter);
    }
    if (overdueOnly) params.set("overdue", "true");

    const res = await fetch(`/api/tasks?${params.toString()}`);
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.error?.message ?? "Failed to load tasks.");
    }
    return {
      rows: (json.data ?? []) as TaskItem[],
      totalPages: json.meta?.totalPages ?? 1,
      total: json.meta?.total ?? 0,
    };
  }, [page, search, statusFilter, priorityFilter, role, departmentFilter, overdueOnly]);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchTasksData();
      setTasks(result.rows);
      setTotalPages(result.totalPages);
      setTotal(result.total);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Unable to load tasks",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [fetchTasksData, pushToast]);

  useEffect(() => {
    let cancelled = false;
    fetchTasksData()
      .then((result) => {
        if (cancelled) return;
        setTasks(result.rows);
        setTotalPages(result.totalPages);
        setTotal(result.total);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        pushToast({
          type: "error",
          title: "Unable to load tasks",
          message: err instanceof Error ? err.message : undefined,
        });
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchTasksData, pushToast]);

  useEffect(() => {
    if (role !== "EMPLOYEE") return;
    fetch("/api/work-sessions?activeOnly=true&pageSize=1")
      .then((r) => r.json())
      .then((json) => {
        setActiveWorkTaskId(json.activeSession?.taskId ?? (json.activeSession ? "__general__" : null));
      })
      .catch(() => {});
  }, [role]);

  const loadOptionsForDepartment = useCallback(
    async (dept: string) => {
      if (!canManage || !dept) return;
      try {
        const [empRes, projRes] = await Promise.all([
          fetch(`/api/users?role=EMPLOYEE&isActive=true&department=${dept}&pageSize=100`),
          fetch(`/api/projects?department=${dept}&pageSize=100`),
        ]);
        const [empJson, projJson] = await Promise.all([
          empRes.json(),
          projRes.json(),
        ]);
        const empList: EmployeeOption[] = empJson.data ?? [];
        const projList: ProjectOption[] = projJson.data ?? [];
        setEmployees(empList);
        setProjects(projList);
        return { empList, projList };
      } catch {
        setEmployees([]);
        setProjects([]);
      }
      return { empList: [], projList: [] };
    },
    [canManage]
  );

  async function openCreateModal() {
    const initialDept = actorDepartment ?? "TECHNICAL";
    const defaultDeadline = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 16);
    setEditingTask(null);
    const loaded = await loadOptionsForDepartment(initialDept);
    setForm({
      title: "",
      description: "",
      department: initialDept,
      category: initialDept,
      priority: "MEDIUM",
      assignedToId: loaded?.empList[0]?.id ?? "",
      projectId: "",
      deadline: defaultDeadline,
      status: "TODO",
    });
    setModalOpen(true);
  }

  async function openEditModal(task: TaskItem) {
    setEditingTask(task);
    await loadOptionsForDepartment(task.department);
    setForm({
      title: task.title,
      description: task.description,
      department: task.department,
      category: task.category,
      priority: task.priority,
      assignedToId: task.assignedToId,
      projectId: task.projectId ?? "",
      deadline: new Date(task.deadline).toISOString().slice(0, 16),
      status: task.status,
    });
    setModalOpen(true);
  }

  async function handleDepartmentChangeInForm(nextDept: string) {
    const loaded = await loadOptionsForDepartment(nextDept);
    setForm((f) => ({
      ...f,
      department: nextDept,
      assignedToId: loaded?.empList[0]?.id ?? "",
      projectId: "",
    }));
  }

  async function handleTaskSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const endpoint = editingTask
        ? `/api/tasks/${editingTask.id}`
        : "/api/tasks";
      const method = editingTask ? "PATCH" : "POST";

      const payload: Record<string, unknown> = {
        title: form.title,
        description: form.description,
        department: form.department,
        category: form.category,
        priority: form.priority,
        assignedToId: form.assignedToId,
        projectId: form.projectId || null,
        deadline: new Date(form.deadline).toISOString(),
        ...(editingTask ? { status: form.status } : {}),
      };

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Failed to save task.");
      }

      pushToast({
        type: "success",
        title: editingTask ? "Task updated" : "Task created",
        message: `"${json.task.title}" saved successfully.`,
      });
      setModalOpen(false);
      await loadTasks();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Task action failed",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEmployeeStatusChange(taskId: string, nextStatus: string) {
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Failed to update status.");
      }
      pushToast({
        type: "success",
        title: "Status updated",
        message: `Task moved to ${nextStatus.replaceAll("_", " ")}.`,
      });
      await loadTasks();
      if (selectedTask?.id === taskId) {
        await openTaskDetail(taskId);
      }
    } catch (err) {
      pushToast({
        type: "error",
        title: "Status update failed",
        message: err instanceof Error ? err.message : undefined,
      });
    }
  }

  async function openTaskDetail(taskId: string) {
    setDetailLoading(true);
    setCommentText("");
    try {
      const res = await fetch(`/api/tasks/${taskId}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Failed to load task details.");
      }
      setSelectedTask(json.task);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Unable to open task",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTask || !commentText.trim()) return;
    setCommentSubmitting(true);
    try {
      const res = await fetch(`/api/tasks/${selectedTask.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: commentText.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Failed to add comment.");
      }
      setCommentText("");
      await openTaskDetail(selectedTask.id);
      await loadTasks();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Comment failed",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setCommentSubmitting(false);
    }
  }

  async function handleQuickWorkToggle(task: TaskItem) {
    try {
      if (activeWorkTaskId === task.id) {
        const res = await fetch("/api/work-sessions/end", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error?.message ?? "Failed to end work.");
        setActiveWorkTaskId(null);
        pushToast({ type: "success", title: "Work session ended" });
      } else {
        const res = await fetch("/api/work-sessions/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ taskId: task.id }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error?.message ?? "Failed to start work.");
        setActiveWorkTaskId(task.id);
        pushToast({
          type: "success",
          title: "Work session started",
          message: `Tracking time on "${task.title}".`,
        });
      }
    } catch (err) {
      pushToast({
        type: "error",
        title: "Work session action failed",
        message: err instanceof Error ? err.message : undefined,
      });
    }
  }

  const now = new Date();

  const columns: ColumnDef<TaskItem>[] = [
    {
      key: "title",
      header: "Task",
      sortValue: (t) => t.title.toLowerCase(),
      render: (t) => {
        const isOverdue = t.status !== "COMPLETED" && new Date(t.deadline) < now;
        return (
          <div className="max-w-xs">
            <button
              type="button"
              onClick={() => openTaskDetail(t.id)}
              className="text-left font-medium text-[#17202A] hover:text-[#2563EB] cursor-pointer"
            >
              {t.title}
            </button>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#667085]">
              <span>{CLIENT_DEPARTMENT_LABELS[t.department] ?? t.department}</span>
              {t.project ? <span>• {t.project.name}</span> : null}
              {isOverdue ? <StatusBadge status="OVERDUE" /> : null}
            </div>
          </div>
        );
      },
    },
    {
      key: "assignee",
      header: "Assigned To",
      sortValue: (t) => t.assignedTo.name.toLowerCase(),
      render: (t) => (
        <div>
          <p className="text-xs font-medium text-[#17202A]">
            {t.assignedTo.name}
          </p>
          <p className="text-[11px] text-[#667085]">{t.assignedTo.email}</p>
        </div>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      sortValue: (t) => t.priority,
      render: (t) => <StatusBadge status={t.priority} />,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (t) => t.status,
      render: (t) =>
        role === "EMPLOYEE" ? (
          <Select
            aria-label={`Update status for ${t.title}`}
            value={t.status}
            onChange={(e) => handleEmployeeStatusChange(t.id, e.target.value)}
            className="h-8 text-xs w-36"
          >
            <option value="TODO">To Do</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="BLOCKED">Blocked</option>
            <option value="COMPLETED">Completed</option>
          </Select>
        ) : (
          <StatusBadge status={t.status} />
        ),
    },
    {
      key: "deadline",
      header: "Deadline",
      sortValue: (t) => t.deadline,
      render: (t) => (
        <span className="text-xs text-[#667085] whitespace-nowrap">
          {formatShortDate(t.deadline)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (t) => (
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={() => openTaskDetail(t.id)}
          >
            History ({t._count.activities})
          </Button>
          {canManage ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => openEditModal(t)}
            >
              Edit
            </Button>
          ) : (
            <Button
              size="sm"
              variant={activeWorkTaskId === t.id ? "danger" : "outline"}
              disabled={
                activeWorkTaskId !== null && activeWorkTaskId !== taskIdOrActive(t.id)
              }
              onClick={() => handleQuickWorkToggle(t)}
            >
              {activeWorkTaskId === t.id ? (
                <>
                  <Square className="h-3 w-3" />
                  End
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" />
                  Work
                </>
              )}
            </Button>
          )}
        </div>
      ),
    },
  ];

  function taskIdOrActive(id: string) {
    return id;
  }

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="h-4 w-4 text-[#667085] absolute left-3 top-2.5" />
              <Input
                placeholder="Search tasks..."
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
              <option value="TODO">To Do</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="BLOCKED">Blocked</option>
              <option value="COMPLETED">Completed</option>
            </Select>

            <Select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => {
                setPage(1);
                setPriorityFilter(e.target.value);
              }}
              className="w-36"
            >
              <option value="">All Priorities</option>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </Select>

            <label className="inline-flex items-center gap-2 text-xs text-[#4B5563] px-2 cursor-pointer">
              <input
                type="checkbox"
                checked={overdueOnly}
                onChange={(e) => {
                  setPage(1);
                  setOverdueOnly(e.target.checked);
                }}
                className="h-4 w-4 rounded border-[#D1D5DB] text-[#2563EB]"
              />
              <span>Overdue only</span>
            </label>
          </div>

          {canManage ? (
            <Button onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Create Task
            </Button>
          ) : null}
        </div>
      </Card>

      <DataTable
        rows={tasks}
        columns={columns}
        rowKey={(t) => t.id}
        loading={loading}
        emptyTitle="No tasks match these filters"
        emptyDescription={
          canManage
            ? "Create and assign a department task to track execution."
            : "You have no tasks matching these filters."
        }
        pagination={{
          page,
          totalPages,
          total,
          onPageChange: setPage,
        }}
      />

      {/* Create / Edit Task Modal */}
      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTask ? "Edit Task" : "Create & Assign Task"}
        description="Task department must match the assigned employee and associated project."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleTaskSubmit} className="space-y-4">
          <FormField id="task-title" label="Task title" required>
            <Input
              id="task-title"
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="Prepare Q4 compliance checklist"
            />
          </FormField>

          <FormField id="task-desc" label="Detailed description" required>
            <Textarea
              id="task-desc"
              required
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
              placeholder="Outline deliverables, expectations, and review criteria..."
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField id="task-dept" label="Department" required>
              <Select
                id="task-dept"
                value={form.department}
                disabled={role === "MANAGER"}
                onChange={(e) => handleDepartmentChangeInForm(e.target.value)}
              >
                {Object.entries(CLIENT_DEPARTMENT_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField id="task-cat" label="Category" required>
              <Select
                id="task-cat"
                value={form.category}
                onChange={(e) =>
                  setForm((f) => ({ ...f, category: e.target.value }))
                }
              >
                <option value="GENERAL">General</option>
                <option value="TECHNICAL">Technical</option>
                <option value="OPERATIONS">Operations</option>
                <option value="PROJECT_MANAGEMENT">Project Management</option>
                <option value="HUMAN_RESOURCES">Human Resources</option>
                <option value="FINANCE">Finance</option>
              </Select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField id="task-assignee" label="Assigned employee" required>
              <Select
                id="task-assignee"
                required
                value={form.assignedToId}
                onChange={(e) =>
                  setForm((f) => ({ ...f, assignedToId: e.target.value }))
                }
              >
                {employees.length === 0 ? (
                  <option value="">No active employees in department</option>
                ) : (
                  employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.email})
                    </option>
                  ))
                )}
              </Select>
            </FormField>

            <FormField id="task-project" label="Associated project">
              <Select
                id="task-project"
                value={form.projectId}
                onChange={(e) =>
                  setForm((f) => ({ ...f, projectId: e.target.value }))
                }
              >
                <option value="">None (Standalone task)</option>
                {projects.map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField id="task-priority" label="Priority" required>
              <Select
                id="task-priority"
                value={form.priority}
                onChange={(e) =>
                  setForm((f) => ({ ...f, priority: e.target.value }))
                }
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </Select>
            </FormField>

            {editingTask ? (
              <FormField id="task-status" label="Status" required>
                <Select
                  id="task-status"
                  value={form.status}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, status: e.target.value }))
                  }
                >
                  <option value="TODO">To Do</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="BLOCKED">Blocked</option>
                  <option value="COMPLETED">Completed</option>
                </Select>
              </FormField>
            ) : null}

            <FormField id="task-deadline" label="Deadline" required>
              <Input
                id="task-deadline"
                type="datetime-local"
                required
                value={form.deadline}
                onChange={(e) =>
                  setForm((f) => ({ ...f, deadline: e.target.value }))
                }
              />
            </FormField>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => setModalOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              loading={submitting}
              disabled={!form.assignedToId}
            >
              {editingTask ? "Save Changes" : "Assign Task"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Task Detail & Activity Modal */}
      <Dialog
        open={Boolean(selectedTask) || detailLoading}
        onClose={() => setSelectedTask(null)}
        title={selectedTask?.title ?? "Loading task..."}
        description={
          selectedTask
            ? `${CLIENT_DEPARTMENT_LABELS[selectedTask.department] ?? selectedTask.department} • Assigned to ${selectedTask.assignedTo.name}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {detailLoading && !selectedTask ? (
          <p className="text-sm text-[#667085]">Loading task activity...</p>
        ) : selectedTask ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={selectedTask.status} />
              <StatusBadge status={selectedTask.priority} />
              <span className="text-xs text-[#667085] inline-flex items-center gap-1 ml-auto">
                <Clock className="h-3.5 w-3.5" />
                Due {formatOrgDateTime(selectedTask.deadline)}
              </span>
            </div>

            <div className="p-3.5 rounded-[6px] bg-[#F7F8FA] border border-[#E5E7EB] text-sm text-[#17202A] whitespace-pre-wrap">
              {selectedTask.description}
            </div>

            <form onSubmit={handleAddComment} className="space-y-2">
              <FormField id="task-comment" label="Add comment">
                <Textarea
                  id="task-comment"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Share progress notes or questions..."
                  className="min-h-[72px]"
                />
              </FormField>
              <div className="flex justify-end">
                <Button
                  type="submit"
                  size="sm"
                  loading={commentSubmitting}
                  disabled={!commentText.trim()}
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  Post Comment
                </Button>
              </div>
            </form>

            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                Activity Timeline
              </h4>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {selectedTask.activities.map((act) => (
                  <div
                    key={act.id}
                    className="p-3 rounded-[6px] border border-[#E5E7EB] bg-white text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#17202A]">
                        {act.user.name}
                      </span>
                      <span className="text-[#667085]">
                        {formatOrgDateTime(act.createdAt)}
                      </span>
                    </div>
                    <p className="text-[#374151]">{act.message}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
