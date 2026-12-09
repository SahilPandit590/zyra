import "dotenv/config";
import { UserRole } from "@prisma/client";
import { computeNextEmployeeId, normalizeEmployeeIdPrefix } from "../src/lib/employee-id";
import { prisma } from "../src/lib/prisma";
import { hashPassword, validatePasswordStrength } from "../src/lib/security";

export interface SeedAdminResult {
  created: boolean;
  adminId: string;
  email: string;
}

export async function seedInitialAdmin(): Promise<SeedAdminResult> {
  const name = (process.env.SEED_ADMIN_NAME ?? "System Administrator").trim();
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!email) {
    throw new Error("SEED_ADMIN_EMAIL environment variable is required.");
  }

  // Check if an ADMIN account already exists anywhere in the database first.
  // Never create another admin or reset an existing admin's password on re-runs.
  const existingAdmin = await prisma.user.findFirst({
    where: { role: UserRole.ADMIN },
    select: { id: true, email: true },
  });

  if (existingAdmin) {
    return {
      created: false,
      adminId: existingAdmin.id,
      email: existingAdmin.email,
    };
  }

  const emailConflict = await prisma.user.findUnique({
    where: { email },
    select: { id: true, role: true },
  });

  if (emailConflict) {
    throw new Error(
      `Cannot seed ADMIN: email "${email}" is already assigned to a non-admin user.`
    );
  }

  if (!password) {
    throw new Error("SEED_ADMIN_PASSWORD environment variable is required.");
  }

  const passwordIssue = validatePasswordStrength(password);
  if (passwordIssue) {
    throw new Error(`SEED_ADMIN_PASSWORD is too weak: ${passwordIssue}`);
  }

  const passwordHash = await hashPassword(password);

  const createdAdmin = await prisma.$transaction(async (tx) => {
    const prefix = normalizeEmployeeIdPrefix(name);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${prefix}))`;
    const existingWithPrefix = await tx.user.findMany({
      where: { employeeId: { startsWith: `${prefix}-` } },
      select: { employeeId: true },
    });
    const adminEmployeeId = computeNextEmployeeId(
      name,
      existingWithPrefix.map((row) => row.employeeId)
    );

    const admin = await tx.user.create({
      data: {
        employeeId: adminEmployeeId,
        name,
        email,
        passwordHash,
        passwordSetAt: new Date(),
        role: UserRole.ADMIN,
        department: null,
        jobTitle: "System Administrator",
        managerId: null,
        isActive: true,
      },
      select: { id: true, email: true },
    });

    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "ADMIN_SEEDED",
        targetType: "USER",
        targetId: admin.id,
        metadata: { email: admin.email },
      },
    });

    return admin;
  });

  return {
    created: true,
    adminId: createdAdmin.id,
    email: createdAdmin.email,
  };
}

async function main() {
  const result = await seedInitialAdmin();
  if (result.created) {
    console.info(`Seeded initial ADMIN account (${result.email}).`);
  } else {
    console.info(
      `ADMIN account already exists (${result.email}); skipping creation and preserving existing password.`
    );
  }
}

const isDirectExecution =
  typeof process !== "undefined" &&
  process.argv[1] !== undefined &&
  process.argv[1].replaceAll("\\", "/").endsWith("prisma/seed.ts");

if (isDirectExecution) {
  main()
    .catch((err) => {
      console.error("[seed] Failed:", err instanceof Error ? err.message : err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
