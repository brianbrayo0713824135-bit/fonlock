import { Prisma } from "@prisma/client";

export type MappedPrismaError = {
  status: 409 | 503;
  message: string;
};

export function mapPrismaError(
  error: unknown,
  duplicateMessage = "A record with those unique details already exists.",
): MappedPrismaError | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return null;
  }
  if (error.code === "P2002") {
    return { status: 409, message: duplicateMessage };
  }
  if (error.code === "P2021" || error.code === "P2022") {
    return {
      status: 503,
      message:
        "The FonLock database schema is missing a required migration. Please apply pending migrations and try again.",
    };
  }
  return null;
}
