import { NextRequest } from "next/server";
import {
  hashDeviceCredential,
  isDeviceCredential,
} from "@/lib/device-credentials";
import { prisma } from "@/lib/prisma";

type DeviceAuthentication =
  | {
      ok: true;
      credentialId: string;
      businessId: string;
      deviceId: string;
      deviceStatus: string;
      credentialTokenHash: string;
    }
  | {
      ok: false;
      status: 401 | 403;
      error: string;
    };

export async function authenticateDeviceRequest(
  request: NextRequest,
): Promise<DeviceAuthentication> {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];
  if (!token || !isDeviceCredential(token)) {
    return {
      ok: false,
      status: 401,
      error: "Device authentication is required.",
    };
  }

  const credential = await prisma.deviceCredential.findUnique({
    where: { tokenHash: hashDeviceCredential(token) },
    select: {
      id: true,
      businessId: true,
      deviceId: true,
      revokedAt: true,
      tokenHash: true,
      device: { select: { status: true } },
    },
  });
  if (!credential || credential.revokedAt !== null) {
    return {
      ok: false,
      status: 401,
      error: "Device credential is invalid or revoked.",
    };
  }
  if (credential.device.status === "RELEASED") {
    return {
      ok: false,
      status: 403,
      error: "This device has been released from FonLock.",
    };
  }

  return {
    ok: true,
    credentialId: credential.id,
    businessId: credential.businessId,
    deviceId: credential.deviceId,
    deviceStatus: credential.device.status,
    credentialTokenHash: credential.tokenHash,
  };
}
