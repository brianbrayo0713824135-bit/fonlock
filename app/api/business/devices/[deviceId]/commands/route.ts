import { randomBytes, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/auth";
import { deviceCommandPayload, signDeviceCommand } from "@/lib/device-management";
import { prisma } from "@/lib/prisma";
import { mapPrismaError } from "@/lib/prisma-errors";
import { readBoundedJson } from "@/lib/request-body";
import { getTenantActor } from "@/lib/tenant-api";

export const runtime = "nodejs";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

type RouteContext = { params: Promise<{ deviceId: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const access = await getTenantActor(request, "devices.read");
  if (!access.ok) {
    return errorResponse(access.status === 401 ? "Authentication required." : "Forbidden.", access.status);
  }
  const { deviceId } = await context.params;
  if (!UUID_PATTERN.test(deviceId)) return errorResponse("Device ID is invalid.", 400);

  try {
    const device = await prisma.device.findFirst({
      where: { id: deviceId, businessId: access.actor.businessId },
      select: { id: true },
    });
    if (!device) return errorResponse("Device not found.", 404);

    const commands = await prisma.deviceCommand.findMany({
      where: { businessId: access.actor.businessId, deviceId },
      orderBy: [{ createdAt: "desc" }],
      take: 25,
      select: {
        id: true,
        type: true,
        status: true,
        reason: true,
        agreementId: true,
        expiresAt: true,
        createdAt: true,
        result: {
          select: {
            outcome: true,
            deviceOwnerReported: true,
            receivedAt: true,
          },
        },
      },
    });
    return NextResponse.json(
      {
        commands: commands.map((command) => ({
          id: command.id,
          type: command.type,
          status: command.status,
          reason: command.reason,
          agreementId: command.agreementId,
          expiresAt: command.expiresAt.toISOString(),
          createdAt: command.createdAt.toISOString(),
          result: command.result
            ? {
                outcome: command.result.outcome,
                deviceOwnerReported: command.result.deviceOwnerReported,
                receivedAt: command.result.receivedAt.toISOString(),
              }
            : null,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const mapped = mapPrismaError(error);
    if (mapped) {
      return errorResponse(mapped.message, mapped.status);
    }
    throw error;
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  const access = await getTenantActor(request, "devices.write");
  if (!access.ok) {
    return errorResponse(access.status === 401 ? "Authentication required." : "Forbidden.", access.status);
  }
  if (!hasTrustedOrigin(request)) {
    return errorResponse("Request origin is not allowed.", 403);
  }
  const { deviceId } = await context.params;
  if (!UUID_PATTERN.test(deviceId)) return errorResponse("Device ID is invalid.", 400);
  const body = await readBoundedJson(request);
  if (body.kind !== "ok" || typeof body.value !== "object" || body.value === null) {
    return errorResponse(body.kind === "too-large" ? "Request body is too large." : "Request body must be valid JSON.", body.kind === "too-large" ? 413 : 400);
  }
  const input = body.value as Record<string, unknown>;
  const type = input.type;
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  const agreementId = typeof input.agreementId === "string" ? input.agreementId : null;
  if (type !== "RESTRICT" && type !== "RELEASE") {
    return errorResponse("Command type must be RESTRICT or RELEASE.", 400);
  }
  if (reason.length < 10 || reason.length > 500) {
    return errorResponse("A reason of 10 to 500 characters is required.", 400);
  }
  if (agreementId !== null && !UUID_PATTERN.test(agreementId)) {
    return errorResponse("Agreement ID is invalid.", 400);
  }

  const idempotencyKey = request.headers.get("idempotency-key")?.trim();
  if (!idempotencyKey || idempotencyKey.length > 100) {
    return errorResponse("A unique Idempotency-Key header is required.", 400);
  }

  const device = await prisma.device.findFirst({
    where: { id: deviceId, businessId: access.actor.businessId },
    select: {
      id: true,
      agreements: agreementId
        ? { where: { id: agreementId }, select: { id: true } }
        : { select: { id: true }, take: 1 },
      credentials: { where: { revokedAt: null }, select: { tokenHash: true }, take: 1 },
    },
  });
  if (!device || device.agreements.length === 0 || device.credentials.length !== 1) {
    return errorResponse("Device, agreement, or active credential was not found.", 404);
  }
  if (agreementId && device.agreements[0]?.id !== agreementId) {
    return errorResponse("Agreement is not associated with this device.", 409);
  }

  const commandId = randomUUID();
  const nonce = randomBytes(16).toString("hex");
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  const resolvedAgreementId = agreementId ?? device.agreements[0]?.id ?? null;
  const payload = deviceCommandPayload({ id: commandId, type, nonce, agreementId: resolvedAgreementId, expiresAt });
  const signature = signDeviceCommand(device.credentials[0].tokenHash, payload);

  try {
    const command = await prisma.$transaction(async (transaction) => {
      const created = await transaction.deviceCommand.create({
        data: {
          id: commandId,
          businessId: access.actor.businessId,
          deviceId,
          agreementId: resolvedAgreementId,
          type,
          idempotencyKey,
          nonce,
          reason,
          signature,
          expiresAt,
        },
        select: { id: true, type: true, nonce: true, agreementId: true, expiresAt: true, signature: true },
      });
      await transaction.devicePolicy.upsert({
        where: { businessId_deviceId: { businessId: access.actor.businessId, deviceId } },
        create: { businessId: access.actor.businessId, deviceId, restrictionsEnabled: type === "RESTRICT" },
        update: { restrictionsEnabled: type === "RESTRICT" },
      });
      await transaction.auditLog.create({
        data: {
          businessId: access.actor.businessId,
          actorId: access.actor.userId,
          action: type === "RESTRICT" ? "DEVICE_RESTRICTION_AUTHORISED" : "DEVICE_RELEASE_AUTHORISED",
          targetType: "DEVICE",
          targetId: deviceId,
        },
      });
      return created;
    });
    return NextResponse.json({
      command: {
        id: command.id,
        type: command.type,
        agreementId: command.agreementId,
        expiresAt: command.expiresAt.toISOString(),
        status: "QUEUED",
      },
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const mapped = mapPrismaError(
      error,
      "This idempotency key was already used.",
    );
    if (mapped) {
      return errorResponse(mapped.message, mapped.status);
    }
    throw error;
  }
}
