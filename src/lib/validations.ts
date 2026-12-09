import {
  Department,
  ProjectStatus,
  TaskCategory,
  TaskPriority,
  TaskStatus,
  UserRole,
} from "@prisma/client";
import { z } from "zod";
import { validatePasswordStrength } from "./security";

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address.");

const passwordField = z
  .string()
  .min(10, "Password must be at least 10 characters.")
  .max(128, "Password must be at most 128 characters.")
  .superRefine((value, ctx) => {
    const issue = validatePasswordStrength(value);
    if (issue) {
      ctx.addIssue({
        code: "custom",
        message: issue,
      });
    }
  });

export const loginSchema = z
  .object({
    email: z
      .union([emailField, z.literal("")])
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    employeeId: z
      .string()
      .trim()
      .toUpperCase()
      .max(64, "Employee ID is too long.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    password: z.string().min(1, "Password is required.").max(128),
    rememberMe: z.boolean().optional().default(false),
  })
  .refine((data) => Boolean(data.email || data.employeeId), {
    message: "Enter your work email or Employee ID.",
    path: ["email"],
  });

export const forgotPasswordSchema = z.object({
  email: emailField,
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(16, "Reset token is invalid."),
    password: passwordField,
    confirmPassword: z.string().min(1, "Please confirm your password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const createUserSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(100),
  email: emailField,
  role: z.nativeEnum(UserRole),
  department: z.nativeEnum(Department).nullable().optional(),
  jobTitle: z
    .string()
    .trim()
    .min(2, "Job title must be at least 2 characters.")
    .max(100),
  managerId: z.string().trim().min(1).nullable().optional(),
  employeeId: z
    .never("Employee ID is automatically generated and cannot be set manually.")
    .optional(),
});

export const updateUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(100)
    .optional(),
  jobTitle: z
    .string()
    .trim()
    .min(2, "Job title must be at least 2 characters.")
    .max(100)
    .optional(),
  role: z.nativeEnum(UserRole).optional(),
  department: z.nativeEnum(Department).nullable().optional(),
  managerId: z.string().trim().min(1).nullable().optional(),
  isActive: z.boolean().optional(),
  replacementManagerId: z.string().trim().min(1).nullable().optional(),
  employeeId: z
    .never("Employee ID is immutable and cannot be modified.")
    .optional(),
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters.").max(160),
  description: z
    .string()
    .trim()
    .min(5, "Description must be at least 5 characters.")
    .max(5000),
  department: z.nativeEnum(Department),
  category: z.nativeEnum(TaskCategory).default(TaskCategory.GENERAL),
  priority: z.nativeEnum(TaskPriority).default(TaskPriority.MEDIUM),
  assignedToId: z.string().trim().min(1, "Assigned employee is required."),
  projectId: z.string().trim().min(1).nullable().optional(),
  deadline: z.coerce.date(),
});

export const updateTaskSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().min(5).max(5000).optional(),
  status: z.nativeEnum(TaskStatus).optional(),
  priority: z.nativeEnum(TaskPriority).optional(),
  category: z.nativeEnum(TaskCategory).optional(),
  department: z.nativeEnum(Department).optional(),
  assignedToId: z.string().trim().min(1).optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
  deadline: z.coerce.date().optional(),
});

export const taskCommentSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Comment cannot be empty.")
    .max(2000, "Comment cannot exceed 2000 characters."),
});

export const createProjectSchema = z.object({
  name: z.string().trim().min(2, "Project name must be at least 2 characters.").max(120),
  description: z.string().trim().max(4000).nullable().optional(),
  status: z.nativeEnum(ProjectStatus).default(ProjectStatus.PLANNING),
  department: z.nativeEnum(Department),
  memberIds: z.array(z.string().trim().min(1)).optional().default([]),
});

export const updateProjectSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  status: z.nativeEnum(ProjectStatus).optional(),
});

export const projectMemberSchema = z.object({
  userId: z.string().trim().min(1, "User ID is required."),
});

export const startWorkSessionSchema = z.object({
  taskId: z.string().trim().min(1).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const endWorkSessionSchema = z.object({
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required.").max(128),
    newPassword: passwordField,
    confirmPassword: z.string().min(1, "Please confirm your new password."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });
