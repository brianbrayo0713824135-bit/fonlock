import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import {
  createDeviceCredential,
  DEVICE_CONSENT_VERSION,
} from "@/lib/device-credentials";
import { prisma } from "@/lib/prisma";
import { mapPrismaError } from "@/lib/prisma-errors";
import { readBoundedJson } from "@/lib/request-body";

export const runtime = "nodejs";
const ACTIVATION_CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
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
  const input = body.value as {
    code?: unknown;
    consent?: unknown;
    consentVersion?: unknown;
  };
  if (
    typeof input.code !== "string" ||
    !ACTIVATION_CODE_PATTERN.test(input.code) ||
    input.consent !== true ||
    input.consentVersion !== DEVICE_CONSENT_VERSION
  ) {
    return errorResponse("A valid activation code and explicit consent are required.", 400);
  }

  const tokenHash = createHash("sha256").update(input.code).digest("hex");

  const credential = createDeviceCredential();
  const now = new Date();
  const enrollmentId = randomUUID();
  const deviceCredentialId = randomUUID();

  let result: "invalid" | "expired" | "agreement-inactive" | "device-released" | "enrolled";
  try {
    result = await prisma.$transaction(async (transaction) => {
    const activation = await transaction.activationCode.findUnique({
      where: { codeHash: tokenHash },
      select: {
        id: true,
        businessId: true,
        agreementId: true,
        expiresAt: true,
        usedAt: true,
        revokedAt: true,
        agreement: {
          select: {
            status: true,
            customerAcceptedAt: true,
            deviceId: true,
            device: { select: { status: true } },
          },
        },
      },
    });
    if (!activation) {
      return "invalid" as const;
    }
    await transaction.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT "id"
      FROM "ActivationCode"
      WHERE "id" = ${activation.id}::uuid
      FOR UPDATE
    `);
    const currentActivation = await transaction.activationCode.findUnique({
      where: { id: activation.id },
      select: { expiresAt: true, usedAt: true, revokedAt: true },
    });
    if (
      !currentActivation ||
      currentActivation.usedAt !== null ||
      currentActivation.revokedAt !== null ||
      currentActivation.expiresAt <= now
    ) {
      return "expired" as const;
    }
    if (
      activation.agreement.status !== "ACTIVE" ||
      activation.agreement.customerAcceptedAt === null
    ) {
      return "agreement-inactive" as const;
    }
    if (activation.agreement.device.status === "RELEASED") {
      return "device-released" as const;
    }

    await transaction.activationCode.update({
      where: { id: activation.id },
      data: { usedAt: now, attempts: { increment: 1 } },
    });
    await transaction.deviceCredential.updateMany({
      where: {
        businessId: activation.businessId,
        deviceId: activation.agreement.deviceId,
        revokedAt: null,
      },
      data: { revokedAt: now },
    });
    await transaction.deviceEnrolment.updateMany({
      where: {
        businessId: activation.businessId,
        deviceId: activation.agreement.deviceId,
        endedAt: null,
      },
      data: { endedAt: now },
    });
    await transaction.deviceEnrolment.create({
      data: {
        id: enrollmentId,
        businessId: activation.businessId,
        deviceId: activation.agreement.deviceId,
        method: "LIMITED_MANAGEMENT",
        consentVersion: DEVICE_CONSENT_VERSION,
        consentedAt: now,
        enrolledAt: now,
      },
    });
    await transaction.deviceCredential.create({
      data: {
        id: deviceCredentialId,
        businessId: activation.businessId,
        deviceId: activation.agreement.deviceId,
        tokenHash: credential.tokenHash,
        lastUsedAt: now,
      },
    });
    await transaction.device.update({
      where: { id: activation.agreement.deviceId },
      data: {
        status: "LIMITED_MANAGEMENT",
        enrolmentId: enrollmentId,
        lastConnectedAt: now,
      },
    });
    await transaction.auditLog.create({
      data: {
        businessId: activation.businessId,
        action: "DEVICE_ENROLLED_LIMITED",
        targetType: "DEVICE",
        targetId: activation.agreement.deviceId,
      },
    });
    return "enrolled" as const;
    });
  } catch (error) {
    const mapped = mapPrismaError(error);
    if (mapped) {
      return errorResponse(mapped.message, mapped.status);
    }
    throw error;
  }

  if (result === "invalid") {
    return errorResponse("Activation code is invalid.", 404);
  }
  if (result === "expired") {
    return errorResponse("Activation code has expired or was already used.", 410);
  }
  if (result === "agreement-inactive") {
    return errorResponse("A customer-accepted active agreement is required.", 409);
  }
  if (result === "device-released") {
    return errorResponse("This device has been released from FonLock.", 409);
  }

  return NextResponse.json(
    {
      deviceCredential: credential.token,
      managementMode: "reporting-only",
      status: "LIMITED_MANAGEMENT",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
