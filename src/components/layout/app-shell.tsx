"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Building2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { EmployeeIdBadge } from "@/components/ui/employee-id-badge";
import {
  CLIENT_DEPARTMENT_LABELS,
  CLIENT_ROLE_LABELS,
} from "@/components/ui/format";

export interface ShellUser {
  id: string;
  employeeId?: string | null;
  name: string;
  email: string;
  role: string;
  department: string | null;
  jobTitle: string;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_NAV: NavItem[] = [
  { label: "Overview", href: "/admin", icon: LayoutDashboard },
  { label: "Departments", href: "/admin/departments", icon: Building2 },
  { label: "Employees", href: "/admin/employees", icon: Users },
  { label: "Managers", href: "/admin/managers", icon: ShieldCheck },
  { label: "Attendance", href: "/admin/attendance", icon: Clock },
  { label: "Projects", href: "/admin/projects", icon: FolderKanban },
  { label: "Tasks", href: "/admin/tasks", icon: CheckSquare },
  { label: "Reports", href: "/admin/reports", icon: BarChart3 },
  { label: "Settings", href: "/admin/settings", icon: Settings },
];

const MANAGER_NAV: NavItem[] = [
  { label: "Overview", href: "/manager", icon: LayoutDashboard },
  { label: "My Employees", href: "/manager/employees", icon: Users },
  { label: "Tasks", href: "/manager/tasks", icon: CheckSquare },
  { label: "Projects", href: "/manager/projects", icon: FolderKanban },
  { label: "Attendance", href: "/manager/attendance", icon: Clock },
  { label: "Reports", href: "/manager/reports", icon: BarChart3 },
];

const EMPLOYEE_NAV: NavItem[] = [
  { label: "Overview", href: "/employee", icon: LayoutDashboard },
  { label: "My Tasks", href: "/employee/tasks", icon: CheckSquare },
  { label: "My Projects", href: "/employee/projects", icon: FolderKanban },
  { label: "Attendance", href: "/employee/attendance", icon: Clock },
  { label: "Profile", href: "/employee/profile", icon: UserCircle2 },
];

function getNavForRole(role: string): NavItem[] {
  if (role === "ADMIN") return ADMIN_NAV;
  if (role === "EMPLOYEE") return EMPLOYEE_NAV;
  return MANAGER_NAV;
}

function getBreadcrumbs(pathname: string, nav: NavItem[]) {
  const active = nav.find((item) => item.href === pathname);
  const root = nav[0];
  if (!active || active.href === root?.href) {
    return [{ label: root?.label ?? "Workspace", href: root?.href ?? "/" }];
  }
  return [
    { label: root?.label ?? "Workspace", href: root?.href ?? "/" },
    { label: active.label, href: active.href },
  ];
}

export function AppShell({
  user,
  title,
  subtitle,
  actions,
  children,
}: {
  user: ShellUser;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const navItems = getNavForRole(user.role);
  const breadcrumbs = getBreadcrumbs(pathname, navItems);

  // Periodic website presence heartbeat while tab is active
  useEffect(() => {
    let active = true;
    const sendHeartbeat = () => {
      if (!active || document.visibilityState === "hidden") return;
      fetch("/api/attendance/heartbeat", { method: "POST" }).catch(() => {});
    };
    sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") sendHeartbeat();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  async function handleLogout() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login?signedOut=1");
      router.refresh();
    }
  }

  const profileHref =
    user.role === "ADMIN"
      ? "/admin/settings"
      : user.role === "EMPLOYEE"
        ? "/employee/profile"
        : "/manager/attendance";

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E5E7EB]">
      <div className="h-14 px-4 border-b border-[#E5E7EB] flex items-center justify-between">
        <Link
          href={navItems[0]?.href ?? "/"}
          className="flex items-center gap-2.5 focus:outline-none"
        >
          <div className="h-7 w-7 rounded-[6px] bg-[#172B4D] text-white flex items-center justify-center font-semibold text-sm">
            Z
          </div>
          <div className="leading-tight">
            <span className="block text-sm font-semibold text-[#172B4D] tracking-tight">
              Zyra
            </span>
            <span className="block text-[11px] text-[#667085]">
              Workforce Suite
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-[6px] text-[#667085] hover:bg-[#F3F4F6] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-3 py-3 border-b border-[#E5E7EB] bg-[#FAFAFB]">
        <p className="text-[11px] font-medium uppercase tracking-wider text-[#667085]">
          {user.role === "ADMIN"
            ? "Organization Control"
            : user.department
              ? CLIENT_DEPARTMENT_LABELS[user.department] ?? user.department
              : "Workspace"}
        </p>
        <p className="mt-0.5 text-xs font-medium text-[#17202A] truncate">
          {CLIENT_ROLE_LABELS[user.role] ?? user.role}
        </p>
      </div>

      <nav
        aria-label="Workspace navigation"
        className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5"
      >
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-2.5 px-3 py-2 rounded-[6px] text-sm font-medium transition-colors",
                isActive
                  ? "bg-[#EFF6FF] text-[#172B4D]"
                  : "text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#17202A]"
              )}
            >
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0",
                  isActive ? "text-[#2563EB]" : "text-[#667085]"
                )}
              />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#E5E7EB] space-y-2">
        <div className="px-2 py-1.5">
          <p className="text-xs font-semibold text-[#17202A] truncate">
            {user.name}
          </p>
          <p className="text-[11px] text-[#667085] truncate">{user.email}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          disabled={signingOut}
          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[6px] text-xs font-medium text-[#4B5563] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors cursor-pointer disabled:opacity-60"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          <span>{signingOut ? "Signing out..." : "Sign out"}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] text-[#17202A]">
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-[#17202A]/40"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <div className="w-64 h-full">{sidebarContent}</div>
        </div>
      ) : null}

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#E5E7EB] px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 rounded-[6px] border border-[#E5E7EB] text-[#4B5563] hover:bg-[#F3F4F6] cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb.href}>
                  {idx > 0 ? (
                    <ChevronRight className="h-3.5 w-3.5 text-[#9CA3AF] shrink-0" />
                  ) : null}
                  <Link
                    href={crumb.href}
                    className={cn(
                      "truncate",
                      idx === breadcrumbs.length - 1
                        ? "font-medium text-[#17202A]"
                        : "text-[#667085] hover:text-[#17202A]"
                    )}
                  >
                    {crumb.label}
                  </Link>
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[#ECFDF3] border border-[#BBF7D0] text-[#15803D] text-xs font-medium"
              title="Website presence heartbeat active"
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Online</span>
            </div>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                aria-expanded={profileMenuOpen}
                className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-[6px] border border-[#E5E7EB] bg-white hover:bg-[#F7F8FA] text-xs font-medium text-[#17202A] cursor-pointer"
              >
                <span className="h-6 w-6 rounded-[6px] bg-[#172B4D] text-white flex items-center justify-center text-[11px] font-semibold">
                  {user.name.slice(0, 2).toUpperCase()}
                </span>
                <span className="hidden md:inline max-w-[140px] truncate">
                  {user.name}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[#667085]" />
              </button>

              {profileMenuOpen ? (
                <div className="absolute right-0 mt-1.5 w-56 bg-white border border-[#E5E7EB] rounded-[8px] shadow-md py-1.5 z-40">
                  <div className="px-3 py-2 border-b border-[#E5E7EB] space-y-1.5">
                    <div>
                      <p className="text-xs font-semibold text-[#17202A] truncate">
                        {user.name}
                      </p>
                      <p className="text-[11px] text-[#667085] truncate">
                        {user.jobTitle}
                      </p>
                    </div>
                    {user.employeeId ? (
                      <EmployeeIdBadge
                        employeeId={user.employeeId}
                        compact
                        className="w-full justify-between"
                      />
                    ) : null}
                  </div>
                  <Link
                    href={profileHref}
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-xs text-[#374151] hover:bg-[#F7F8FA]"
                  >
                    <UserCircle2 className="h-3.5 w-3.5 text-[#667085]" />
                    <span>
                      {user.role === "ADMIN" ? "Settings & Audit" : "My Account"}
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={signingOut}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer disabled:opacity-60"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{signingOut ? "Signing out..." : "Sign out"}</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        {/* Page header & main content */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold text-[#17202A] tracking-tight">
                {title}
              </h1>
              {subtitle ? (
                <p className="mt-1 text-sm text-[#667085]">{subtitle}</p>
              ) : null}
            </div>
            {actions ? (
              <div className="flex flex-wrap items-center gap-2">{actions}</div>
            ) : null}
          </div>

          {children}
        </main>
      </div>
    </div>
  );
}
