import { NextRequest, NextResponse } from "next/server";
import { authenticateDeviceRequest } from "@/lib/device-api";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const authentication = await authenticateDeviceRequest(request);
  if (!authentication.ok) {
    return errorResponse(authentication.error, authentication.status);
  }

  const now = new Date();
  const result = await prisma.$transaction(async (transaction) => {
    const revoked = await transaction.deviceCredential.updateMany({
      where: {
        id: authentication.credentialId,
        businessId: authentication.businessId,
        deviceId: authentication.deviceId,
        revokedAt: null,
      },
      data: { revokedAt: now, lastUsedAt: now },
    });
    if (revoked.count !== 1) {
      return "not-active" as const;
    }

    await transaction.deviceEnrolment.updateMany({
      where: {
        businessId: authentication.businessId,
        deviceId: authentication.deviceId,
        endedAt: null,
      },
      data: { endedAt: now },
    });
    const device = await transaction.device.updateMany({
      where: {
        id: authentication.deviceId,
        businessId: authentication.businessId,
        status: { not: "RELEASED" },
      },
      data: { status: "REGISTERED", enrolmentId: null },
    });
    if (device.count !== 1) {
      return "released" as const;
    }
    await transaction.auditLog.create({
      data: {
        businessId: authentication.businessId,
        action: "DEVICE_CREDENTIAL_REVOKED_BY_CUSTOMER",
        targetType: "DEVICE",
        targetId: authentication.deviceId,
      },
    });
    return "logged-out" as const;
  });

  if (result === "released") {
    return errorResponse("This device has been released from FonLock.", 403);
  }
  if (result === "logged-out") {
    return NextResponse.json(
      { status: "logged-out", managementMode: "reporting-only" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (result === "not-active") {
    return errorResponse("Device access has already been removed.", 409);
  }
  return errorResponse("Device access could not be revoked.", 409);
}
