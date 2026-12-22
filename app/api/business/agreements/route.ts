import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/auth";
import { getTenantActor } from "@/lib/tenant-api";
import {
  formatKesCents,
  parseKesAmount,
  planInstalments,
  type InstalmentFrequency,
} from "@/lib/finance";
import { prisma } from "@/lib/prisma";
import { mapPrismaError } from "@/lib/prisma-errors";
import { readBoundedJson } from "@/lib/request-body";

export const runtime = "nodejs";
const PAGE_SIZE = 50;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const FREQUENCIES = new Set<InstalmentFrequency>([
  "DAILY",
  "WEEKLY",
  "MONTHLY",
]);

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function parseStartDate(value: unknown): Date | null {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return null;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString().slice(0, 10) === value ? parsed : null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const access = await getTenantActor(request, "agreements.read");
  if (!access.ok) {
    return errorResponse(
      access.status === 401 ? "Authentication required." : "Forbidden.",
      access.status,
    );
  }

  const cursor = request.nextUrl.searchParams.get("cursor");
  if (cursor !== null && !UUID_PATTERN.test(cursor)) {
    return errorResponse("Cursor is invalid.", 400);
  }

  const agreements = await prisma.financingAgreement.findMany({
    where: { businessId: access.actor.businessId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: {
      id: true,
      agreementNumber: true,
      customerId: true,
      deviceId: true,
      originalPrice: true,
      deposit: true,
      financedAmount: true,
      instalmentAmount: true,
      frequency: true,
      gracePeriodDays: true,
      startsAt: true,
      endsAt: true,
      status: true,
      createdAt: true,
      customer: { select: { fullName: true, reference: true } },
      device: { select: { manufacturer: true, model: true, status: true } },
      _count: { select: { instalments: true, payments: true } },
    },
  });
  const hasMore = agreements.length > PAGE_SIZE;
  const page = agreements.slice(0, PAGE_SIZE);

  return NextResponse.json(
    {
      agreements: page,
      nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const access = await getTenantActor(request, "agreements.write");
  if (!access.ok) {
    return errorResponse(
      access.status === 401 ? "Authentication required." : "Forbidden.",
      access.status,
    );
  }
  if (!hasTrustedOrigin(request)) {
    return errorResponse("Request origin is not allowed.", 403);
  }
  if (
    request.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase() !== "application/json"
  ) {
    return errorResponse("Expected an application/json request.", 415);
  }

  const result = await readBoundedJson(request);
  if (result.kind === "too-large") {
    return errorResponse("Request body is too large.", 413);
  }
  if (result.kind === "invalid") {
    return errorResponse("Request body must be valid JSON.", 400);
  }
  if (
    typeof result.value !== "object" ||
    result.value === null ||
    Array.isArray(result.value)
  ) {
    return errorResponse("Request body must be an object.", 400);
  }

  const input = result.value as {
    customerId?: unknown;
    deviceId?: unknown;
    originalPrice?: unknown;
    deposit?: unknown;
    instalmentAmount?: unknown;
    frequency?: unknown;
    startsAt?: unknown;
    gracePeriodDays?: unknown;
  };
  const originalPrice = parseKesAmount(input.originalPrice);
  const deposit = parseKesAmount(input.deposit);
  const instalmentAmount = parseKesAmount(input.instalmentAmount);
  const startsAt = parseStartDate(input.startsAt);
  const gracePeriodDays = input.gracePeriodDays ?? 0;
  if (
    typeof input.customerId !== "string" ||
    typeof input.deviceId !== "string" ||
    !UUID_PATTERN.test(input.customerId) ||
    !UUID_PATTERN.test(input.deviceId) ||
    originalPrice === null ||
    originalPrice <= 0n ||
    deposit === null ||
    deposit > originalPrice ||
    instalmentAmount === null ||
    instalmentAmount <= 0n ||
    typeof input.frequency !== "string" ||
    !FREQUENCIES.has(input.frequency as InstalmentFrequency) ||
    startsAt === null ||
    typeof gracePeriodDays !== "number" ||
    !Number.isInteger(gracePeriodDays) ||
    gracePeriodDays < 0 ||
    gracePeriodDays > 365
  ) {
    return errorResponse("Agreement fields are invalid.", 400);
  }

  const frequency = input.frequency as InstalmentFrequency;
  const financedAmount = originalPrice - deposit;
  let instalments;
  try {
    instalments = planInstalments(
      financedAmount,
      instalmentAmount,
      frequency,
      startsAt,
    );
  } catch (error) {
    if (error instanceof RangeError) {
      return errorResponse(error.message, 422);
    }
    throw error;
  }

  const assignedDevice = await prisma.device.findFirst({
    where: {
      id: input.deviceId,
      businessId: access.actor.businessId,
      customerId: input.customerId,
    },
    select: { id: true },
  });
  if (!assignedDevice) {
    return errorResponse("Customer or assigned device not found.", 404);
  }

  const existingOpenAgreement = await prisma.financingAgreement.findFirst({
    where: {
      businessId: access.actor.businessId,
      deviceId: assignedDevice.id,
      status: { in: ["DRAFT", "ACTIVE", "DISPUTED"] },
    },
    select: { agreementNumber: true, status: true },
  });
  if (existingOpenAgreement) {
    return errorResponse(
      `This device already has an open agreement (${existingOpenAgreement.agreementNumber}, ${existingOpenAgreement.status}).`,
      409,
    );
  }

  const agreementNumber =
    `FL-${startsAt.toISOString().slice(0, 10).replace(/-/g, "")}-` +
    randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
  try {
    const agreement = await prisma.$transaction(async (transaction) => {
      const created = await transaction.financingAgreement.create({
        data: {
          businessId: access.actor.businessId,
          customerId: input.customerId as string,
          deviceId: assignedDevice.id,
          agreementNumber,
          originalPrice: new Prisma.Decimal(formatKesCents(originalPrice)),
          deposit: new Prisma.Decimal(formatKesCents(deposit)),
          financedAmount: new Prisma.Decimal(formatKesCents(financedAmount)),
          instalmentAmount: new Prisma.Decimal(
            formatKesCents(instalmentAmount),
          ),
          frequency,
          startsAt,
          gracePeriodDays,
          endsAt: instalments.at(-1)?.dueAt ?? null,
          status: "DRAFT",
        },
      });

      if (instalments.length > 0) {
        await transaction.instalment.createMany({
          data: instalments.map((instalment) => ({
            businessId: access.actor.businessId,
            agreementId: created.id,
            sequence: instalment.sequence,
            amount: new Prisma.Decimal(instalment.amount),
            dueAt: instalment.dueAt,
          })),
        });
      }
      await transaction.auditLog.create({
        data: {
          businessId: access.actor.businessId,
          actorId: access.actor.userId,
          action: "AGREEMENT_CREATED",
          targetType: "FINANCING_AGREEMENT",
          targetId: created.id,
        },
      });
      return created;
    });

    return NextResponse.json(agreement, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const mapped = mapPrismaError(
      error,
      "An agreement with that number already exists.",
    );
    if (mapped) {
      return errorResponse(mapped.message, mapped.status);
    }
    throw error;
  }
}
