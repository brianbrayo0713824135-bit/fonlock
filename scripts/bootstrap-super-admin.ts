import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../lib/password";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const email = process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_SUPER_ADMIN_PASSWORD;
  if (
    !email ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !password ||
    password.length < 12 ||
    password.length > 128
  ) {
    throw new Error(
      "Set a valid BOOTSTRAP_SUPER_ADMIN_EMAIL and a 12-128 character BOOTSTRAP_SUPER_ADMIN_PASSWORD.",
    );
  }

  const existingAdmin = await prisma.user.findFirst({
    where: { role: "SUPER_ADMIN" },
    select: { id: true },
  });
  if (existingAdmin) {
    throw new Error(
      "A super administrator already exists; refusing to create another through bootstrap.",
    );
  }

  const userId = randomUUID();
  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (transaction) => {
    await transaction.user.create({
      data: {
        id: userId,
        email,
        passwordHash,
        role: "SUPER_ADMIN",
        businessId: null,
      },
    });
    await transaction.auditLog.create({
      data: {
        actorId: userId,
        action: "SUPER_ADMIN_BOOTSTRAPPED",
        targetType: "USER",
        targetId: userId,
      },
    });
  });

  console.info(`Created the initial super administrator (${userId}).`);
}

main()
  .catch((error: unknown) => {
    console.error("Super administrator bootstrap failed.", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
