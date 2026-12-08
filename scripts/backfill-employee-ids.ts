import "dotenv/config";
import { PrismaClient, UserRole } from "@prisma/client";
import {
  computeNextEmployeeId,
  normalizeEmployeeIdPrefix,
} from "../src/lib/employee-id";
import { TX_OPTIONS } from "../src/lib/prisma";

const prisma = new PrismaClient();

async function main() {
  const result = await prisma.$transaction(async (tx) => {
    const missingEmployees = await tx.user.findMany({
      where: {
        role: UserRole.EMPLOYEE,
        employeeId: null,
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
      },
    });

    const assigned: Array<{ id: string; email: string; employeeId: string }> = [];

    for (const emp of missingEmployees) {
      const prefix = normalizeEmployeeIdPrefix(emp.name);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${prefix}))`;

      const existingWithPrefix = await tx.user.findMany({
        where: {
          employeeId: {
            startsWith: `${prefix}-`,
          },
        },
        select: {
          employeeId: true,
        },
      });

      const nextEmployeeId = computeNextEmployeeId(
        emp.name,
        existingWithPrefix.map((row) => row.employeeId)
      );

      await tx.user.update({
        where: { id: emp.id },
        data: { employeeId: nextEmployeeId },
      });

      assigned.push({
        id: emp.id,
        email: emp.email,
        employeeId: nextEmployeeId,
      });
    }

    const totalEmployees = await tx.user.count({
      where: { role: UserRole.EMPLOYEE },
    });
    const employeesWithId = await tx.user.count({
      where: {
        role: UserRole.EMPLOYEE,
        employeeId: { not: null },
      },
    });

    return {
      backfilledCount: assigned.length,
      assigned,
      totalEmployees,
      employeesWithId,
    };
  }, TX_OPTIONS);

  console.log(JSON.stringify(result, null, 2));

  if (result.totalEmployees !== result.employeesWithId) {
    throw new Error(
      `Verification failed: ${result.employeesWithId}/${result.totalEmployees} employees have an employeeId.`
    );
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
