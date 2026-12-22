import { randomBytes, randomUUID, createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { mapPrismaError } from "@/lib/prisma-errors";
import { getTenantActor } from "@/lib/tenant-api";
import { readBoundedJson } from "@/lib/request-body";

export const runtime = "nodejs";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTIVATION_CODE_TTL_MS = 30 * 60 * 1000;

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

type RouteContext = {
  params: Promise<{ agreementId: string }>;
};

export async function POST(
  request: NextRequest,
  routeContext: RouteContext,
): Promise<NextResponse> {
  const access = await getTenantActor(request, "devices.write");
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

  const body = await readBoundedJson(request);
  if (body.kind === "too-large") {
    return errorResponse("Request body is too large.", 413);
  }
  if (
    body.kind !== "ok" ||
    typeof body.value !== "object" ||
    body.value === null ||
    Array.isArray(body.value)
  ) {
    return errorResponse("Request body must be a JSON object.", 400);
  }

  const { agreementId } = await routeContext.params;
  if (!UUID_PATTERN.test(agreementId)) {
    return errorResponse("Agreement ID is invalid.", 400);
  }

  const code = randomBytes(32).toString("base64url");
  const codeHash = createHash("sha256").update(code).digest("hex");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ACTIVATION_CODE_TTL_MS);
  const activationCodeId = randomUUID();

  let created: "created" | "released" | false;
  try {
    created = await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT "id"
      FROM "FinancingAgreement"
      WHERE "id" = ${agreementId}::uuid
        AND "businessId" = ${access.actor.businessId}::uuid
      FOR UPDATE
    `);
    const agreement = await transaction.financingAgreement.findFirst({
      where: {
        id: agreementId,
        businessId: access.actor.businessId,
        status: "ACTIVE",
        customerAcceptedAt: { not: null },
      },
      select: {
        id: true,
        device: { select: { status: true } },
      },
    });
    if (!agreement) {
      return false;
    }
    if (agreement.device.status === "RELEASED") {
      return "released" as const;
    }

    await transaction.activationCode.updateMany({
      where: {
        businessId: access.actor.businessId,
        agreementId,
        usedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { expiresAt: now, revokedAt: now },
    });
    await transaction.activationCode.create({
      data: {
        id: activationCodeId,
        businessId: access.actor.businessId,
        agreementId,
        codeHash,
        expiresAt,
      },
    });
    await transaction.auditLog.create({
      data: {
        businessId: access.actor.businessId,
        actorId: access.actor.userId,
        action: "DEVICE_ACTIVATION_CODE_CREATED",
        targetType: "FINANCING_AGREEMENT",
        targetId: agreementId,
      },
    });
    return "created" as const;
    });
  } catch (error) {
    const mapped = mapPrismaError(error);
    if (mapped) {
      return errorResponse(mapped.message, mapped.status);
    }
    throw error;
  }

  if (created === "released") {
    return errorResponse("A released device cannot be activated.", 409);
  }
  if (created === false) {
    const agreement = await prisma.financingAgreement.findFirst({
      where: { id: agreementId, businessId: access.actor.businessId },
      select: { id: true },
    });
    return agreement
      ? errorResponse("A customer-accepted active agreement is required.", 409)
      : errorResponse("Agreement not found.", 404);
  }

  return NextResponse.json(
    { code, expiresAt: expiresAt.toISOString(), managementMode: "reporting-only" },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(
  request: NextRequest,
  routeContext: RouteContext,
): Promise<NextResponse> {
  const access = await getTenantActor(request, "devices.read");
  if (!access.ok) {
    return errorResponse(
      access.status === 401 ? "Authentication required." : "Forbidden.",
      access.status,
    );
  }
  const { agreementId } = await routeContext.params;
  if (!UUID_PATTERN.test(agreementId)) {
    return errorResponse("Agreement ID is invalid.", 400);
  }
  const now = new Date();
  try {
    const codes = await prisma.activationCode.findMany({
      where: { businessId: access.actor.businessId, agreementId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, expiresAt: true, usedAt: true, revokedAt: true, attempts: true, createdAt: true },
    });
    return NextResponse.json({
      codes: codes.map((code) => ({
        id: code.id,
        status: code.usedAt
          ? "USED"
          : code.revokedAt
            ? "REVOKED"
            : code.expiresAt <= now
              ? "EXPIRED"
              : "ACTIVE",
        expiresAt: code.expiresAt.toISOString(),
        usedAt: code.usedAt?.toISOString() ?? null,
        attempts: code.attempts,
        createdAt: code.createdAt.toISOString(),
      })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const mapped = mapPrismaError(error);
    if (mapped) {
      return errorResponse(mapped.message, mapped.status);
    }
    throw error;
  }
}

export async function DELETE(
  request: NextRequest,
  routeContext: RouteContext,
): Promise<NextResponse> {
  const access = await getTenantActor(request, "devices.write");
  if (!access.ok) {
    return errorResponse(
      access.status === 401 ? "Authentication required." : "Forbidden.",
      access.status,
    );
  }
  if (!hasTrustedOrigin(request)) {
    return errorResponse("Request origin is not allowed.", 403);
  }
  const { agreementId } = await routeContext.params;
  if (!UUID_PATTERN.test(agreementId)) {
    return errorResponse("Agreement ID is invalid.", 400);
  }
  const now = new Date();
  try {
    const revoked = await prisma.activationCode.updateMany({
      where: {
        businessId: access.actor.businessId,
        agreementId,
        usedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { expiresAt: now, revokedAt: now },
    });
    if (revoked.count > 0) {
      await prisma.auditLog.create({
        data: {
          businessId: access.actor.businessId,
          actorId: access.actor.userId,
          action: "DEVICE_ACTIVATION_CODES_REVOKED",
          targetType: "FINANCING_AGREEMENT",
          targetId: agreementId,
        },
      });
    }
    return NextResponse.json({ revoked: revoked.count }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const mapped = mapPrismaError(error);
    if (mapped) {
      return errorResponse(mapped.message, mapped.status);
    }
    throw error;
  }
}
