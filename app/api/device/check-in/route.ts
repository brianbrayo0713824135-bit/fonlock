import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { authenticateDeviceRequest } from "@/lib/device-api";
import { parseDeviceReport } from "@/lib/device-report";
import { prisma } from "@/lib/prisma";
import { readBoundedJson } from "@/lib/request-body";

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
  const parsedReport = parseDeviceReport(body.value);
  if (!parsedReport.valid) {
    return errorResponse(parsedReport.error, 400);
  }
  const report = parsedReport.report;

  const now = new Date();
  const updated = await prisma.$transaction(async (transaction) => {
    const credentialUpdate = await transaction.deviceCredential.updateMany({
      where: {
        id: authentication.credentialId,
        businessId: authentication.businessId,
        deviceId: authentication.deviceId,
        revokedAt: null,
      },
      data: { lastUsedAt: now },
    });
    if (credentialUpdate.count !== 1) {
      return "revoked" as const;
    }
    const deviceUpdate = await transaction.device.updateMany({
      where: {
        id: authentication.deviceId,
        businessId: authentication.businessId,
        status: { not: "RELEASED" },
      },
      data: {
        lastConnectedAt: now,
        ...(report.androidVersion !== null
          ? { androidVersion: report.androidVersion }
          : {}),
      },
    });
    if (deviceUpdate.count !== 1) {
      return "released" as const;
    }
    await transaction.deviceReport.create({
      data: {
        id: randomUUID(),
        businessId: authentication.businessId,
        deviceId: authentication.deviceId,
        ...report,
        deviceAdminActivatedAt: report.deviceAdminActivatedAt
          ? new Date(report.deviceAdminActivatedAt)
          : null,
        checkedAt: now,
      },
    });
    return "updated" as const;
  });
  if (updated === "revoked") {
    return errorResponse("Device credential is invalid or revoked.", 401);
  }
  if (updated === "released") {
    return errorResponse("This device has been released from FonLock.", 403);
  }

  return NextResponse.json(
    {
      status: authentication.deviceStatus,
      managementMode: "reporting-only",
      checkedInAt: now.toISOString(),
      reportConfidence: "device-reported-not-independently-verified",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
