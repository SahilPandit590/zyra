import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import {
  computeNextEmployeeId,
  normalizeEmployeeIdPrefix,
} from "../src/lib/employee-id";
import { TX_OPTIONS } from "../src/lib/prisma";

const prisma = new PrismaClient();

async function main() {
  const result = await prisma.$transaction(async (tx) => {
    const missingUsers = await tx.user.findMany({
      where: {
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

    for (const user of missingUsers) {
      const prefix = normalizeEmployeeIdPrefix(user.name);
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
        user.name,
        existingWithPrefix.map((row) => row.employeeId)
      );

      await tx.user.update({
        where: { id: user.id },
        data: { employeeId: nextEmployeeId },
      });

      assigned.push({
        id: user.id,
        email: user.email,
        employeeId: nextEmployeeId,
      });
    }

    const totalUsers = await tx.user.count();
    const usersWithId = await tx.user.count({
      where: {
        employeeId: { not: null },
      },
    });

    return {
      backfilledCount: assigned.length,
      assigned,
      totalUsers,
      usersWithId,
    };
  }, TX_OPTIONS);

  console.log(JSON.stringify(result, null, 2));

  if (result.totalUsers !== result.usersWithId) {
    throw new Error(
      `Verification failed: ${result.usersWithId}/${result.totalUsers} users have an employeeId.`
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
