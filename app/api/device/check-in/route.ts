import { NextRequest, NextResponse } from "next/server";
import {
  hashDeviceCredential,
  isDeviceCredential,
} from "@/lib/device-credentials";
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
  const authorization = request.headers.get("authorization") ?? "";
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization);
  const token = match?.[1];
  if (!token || !isDeviceCredential(token)) {
    return errorResponse("Device authentication is required.", 401);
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
  const input = body.value as { androidVersion?: unknown };
  if (
    input.androidVersion !== undefined &&
    (typeof input.androidVersion !== "string" ||
      input.androidVersion.trim().length > 32)
  ) {
    return errorResponse("Device report fields are invalid.", 400);
  }

  const credential = await prisma.deviceCredential.findUnique({
    where: { tokenHash: hashDeviceCredential(token) },
    select: {
      id: true,
      businessId: true,
      deviceId: true,
      revokedAt: true,
      device: { select: { status: true } },
    },
  });
  if (!credential || credential.revokedAt !== null) {
    return errorResponse("Device credential is invalid or revoked.", 401);
  }
  if (credential.device.status === "RELEASED") {
    return errorResponse("This device has been released from FonLock.", 403);
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (transaction) => {
    const credentialUpdate = await transaction.deviceCredential.updateMany({
      where: { id: credential.id, revokedAt: null },
      data: { lastUsedAt: now },
    });
    if (credentialUpdate.count !== 1) {
      return "revoked" as const;
    }
    const deviceUpdate = await transaction.device.updateMany({
      where: {
        id: credential.deviceId,
        businessId: credential.businessId,
        status: { not: "RELEASED" },
      },
      data: {
        lastConnectedAt: now,
        ...(typeof input.androidVersion === "string"
          ? { androidVersion: input.androidVersion.trim() || null }
          : {}),
      },
    });
    return deviceUpdate.count === 1 ? "updated" as const : "released" as const;
  });
  if (updated === "revoked") {
    return errorResponse("Device credential is invalid or revoked.", 401);
  }
  if (updated === "released") {
    return errorResponse("This device has been released from FonLock.", 403);
  }

  return NextResponse.json(
    {
      status: credential.device.status,
      managementMode: "reporting-only",
      checkedInAt: now.toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
