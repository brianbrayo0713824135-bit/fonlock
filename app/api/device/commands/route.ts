import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { authenticateDeviceRequest } from "@/lib/device-api";
import { deviceCommandPayload, verifyDeviceCommand } from "@/lib/device-management";
import { prisma } from "@/lib/prisma";
import { mapPrismaError } from "@/lib/prisma-errors";
import { readBoundedJson } from "@/lib/request-body";

export const runtime = "nodejs";

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(request: NextRequest) {
  const authentication = await authenticateDeviceRequest(request);
  if (!authentication.ok) {
    return errorResponse(authentication.error, authentication.status);
  }
  const now = new Date();
  try {
    const commands = await prisma.deviceCommand.findMany({
      where: {
        businessId: authentication.businessId,
        deviceId: authentication.deviceId,
        expiresAt: { gt: now },
        status: { in: ["QUEUED", "SENT"] },
      },
      orderBy: { createdAt: "asc" },
      take: 10,
    });
    if (commands.length > 0) {
      await prisma.deviceCommand.updateMany({
        where: { id: { in: commands.map((command) => command.id) }, status: "QUEUED" },
        data: { status: "SENT" },
      });
    }
    return NextResponse.json({
      commands: commands.map((command) => ({
        id: command.id,
        type: command.type,
        agreementId: command.agreementId,
        nonce: command.nonce,
        expiresAt: command.expiresAt.toISOString(),
        signature: command.signature,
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

export async function POST(request: NextRequest) {
  const authentication = await authenticateDeviceRequest(request);
  if (!authentication.ok) {
    return errorResponse(authentication.error, authentication.status);
  }
  const body = await readBoundedJson(request);
  if (body.kind !== "ok" || typeof body.value !== "object" || body.value === null) {
    return errorResponse(body.kind === "too-large" ? "Request body is too large." : "Request body must be valid JSON.", body.kind === "too-large" ? 413 : 400);
  }
  const input = body.value as Record<string, unknown>;
  const commandId = typeof input.commandId === "string" ? input.commandId : "";
  const outcome = typeof input.outcome === "string" ? input.outcome.trim() : "";
  const deviceOwnerReported = typeof input.deviceOwnerReported === "boolean" ? input.deviceOwnerReported : null;
  if (!commandId || outcome.length < 2 || outcome.length > 200) {
    return errorResponse("commandId and outcome are required.", 400);
  }

  try {
    const command = await prisma.deviceCommand.findFirst({
      where: {
        id: commandId,
        businessId: authentication.businessId,
        deviceId: authentication.deviceId,
        expiresAt: { gt: new Date() },
        status: { in: ["QUEUED", "SENT"] },
      },
    });
    if (!command || !command.signature) {
      return errorResponse("Command not found, expired or already handled.", 404);
    }
    const payload = deviceCommandPayload({
      id: command.id,
      type: command.type,
      nonce: command.nonce,
      agreementId: command.agreementId,
      expiresAt: command.expiresAt,
    });
    if (!verifyDeviceCommand(authentication.credentialTokenHash, payload, command.signature)) {
      return errorResponse("Command signature is invalid.", 403);
    }

    const succeeded = outcome === "SUCCEEDED";
    await prisma.$transaction(async (transaction) => {
      await transaction.deviceCommand.update({
        where: { id: command.id },
        data: { status: succeeded ? "SUCCEEDED" : "FAILED" },
      });
      await transaction.deviceCommandResult.upsert({
        where: { businessId_commandId: { businessId: authentication.businessId, commandId: command.id } },
        create: {
          id: randomUUID(),
          businessId: authentication.businessId,
          commandId: command.id,
          outcome,
          deviceOwnerReported,
        },
        update: { outcome, deviceOwnerReported, receivedAt: new Date() },
      });
      if (succeeded && deviceOwnerReported === true) {
        await transaction.device.updateMany({
          where: {
            id: authentication.deviceId,
            businessId: authentication.businessId,
            status: { not: "RELEASED" },
          },
          data: {
            status: command.type === "RESTRICT" ? "RESTRICTED" : "ACTIVE",
            lastConnectedAt: new Date(),
          },
        });
      }
      await transaction.auditLog.create({
        data: {
          businessId: authentication.businessId,
          action:
            command.type === "RESTRICT"
              ? succeeded
                ? "DEVICE_RESTRICTION_APPLIED"
                : "DEVICE_RESTRICTION_FAILED"
              : succeeded
                ? "DEVICE_RELEASE_APPLIED"
                : "DEVICE_RELEASE_FAILED",
          targetType: "DEVICE",
          targetId: authentication.deviceId,
        },
      });
    });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const mapped = mapPrismaError(error);
    if (mapped) {
      return errorResponse(mapped.message, mapped.status);
    }
    throw error;
  }
}
