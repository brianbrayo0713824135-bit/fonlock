import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/auth";
import { getTenantActor } from "@/lib/tenant-api";
import { prisma } from "@/lib/prisma";
import { mapPrismaError } from "@/lib/prisma-errors";
import { readBoundedJson } from "@/lib/request-body";

export const runtime = "nodejs";
const PAGE_SIZE = 50;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const access = await getTenantActor(request, "devices.read");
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

  const devices = await prisma.device.findMany({
    where: { businessId: access.actor.businessId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: {
      id: true,
      customerId: true,
      manufacturer: true,
      model: true,
      serialNumber: true,
      imei: true,
      androidVersion: true,
      status: true,
      lastConnectedAt: true,
      createdAt: true,
    },
  });
  const hasMore = devices.length > PAGE_SIZE;
  const page = devices.slice(0, PAGE_SIZE);

  return NextResponse.json(
    {
      devices: page,
      nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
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
    manufacturer?: unknown;
    model?: unknown;
    androidVersion?: unknown;
    serialNumber?: unknown;
    imei?: unknown;
  };
  if (
    typeof input.customerId !== "string" ||
    !UUID_PATTERN.test(input.customerId)
  ) {
    return errorResponse("Select a valid customer.", 400);
  }
  if (
    typeof input.manufacturer !== "string" ||
    input.manufacturer.trim().length < 1 ||
    input.manufacturer.trim().length > 80
  ) {
    return errorResponse("Manufacturer is required (up to 80 characters).", 400);
  }
  if (
    typeof input.model !== "string" ||
    input.model.trim().length < 1 ||
    input.model.trim().length > 120
  ) {
    return errorResponse("Model is required (up to 120 characters).", 400);
  }
  if (
    input.androidVersion !== undefined &&
    input.androidVersion !== null &&
    typeof input.androidVersion !== "string"
  ) {
    return errorResponse("Android version must be text.", 400);
  }
  if (
    input.serialNumber !== undefined &&
    input.serialNumber !== null &&
    typeof input.serialNumber !== "string"
  ) {
    return errorResponse("Serial number must be text.", 400);
  }
  if (
    input.imei !== undefined &&
    input.imei !== null &&
    typeof input.imei !== "string"
  ) {
    return errorResponse("IMEI must be text.", 400);
  }

  const customerId = input.customerId;
  const manufacturer = input.manufacturer.trim();
  const model = input.model.trim();
  const androidVersion =
    typeof input.androidVersion === "string"
      ? input.androidVersion.trim() || null
      : null;
  const serialNumber =
    typeof input.serialNumber === "string"
      ? input.serialNumber.trim() || null
      : null;
  const imei =
    typeof input.imei === "string"
      ? input.imei.trim().replace(/\s+/g, "") || null
      : null;
  if (androidVersion !== null && androidVersion.length > 32) {
    return errorResponse("Android version must be 32 characters or fewer.", 400);
  }
  if (serialNumber !== null && serialNumber.length > 128) {
    return errorResponse("Serial number must be 128 characters or fewer.", 400);
  }
  if (imei !== null && !/^\d{14,17}$/.test(imei)) {
    return errorResponse("IMEI must be 14 to 17 digits.", 400);
  }

  try {
    const customer = await prisma.customer.findFirst({
      where: { id: customerId, businessId: access.actor.businessId },
      select: { id: true },
    });
    if (!customer) {
      return errorResponse("Customer not found.", 404);
    }

    if (serialNumber !== null) {
      const existingSerial = await prisma.device.findFirst({
        where: { businessId: access.actor.businessId, serialNumber },
        select: { id: true },
      });
      if (existingSerial) {
        return errorResponse("A device with this serial number is already registered.", 409);
      }
    }

    const device = await prisma.$transaction(async (transaction) => {
      const created = await transaction.device.create({
        data: {
          businessId: access.actor.businessId,
          customerId: customer.id,
          manufacturer,
          model,
          androidVersion,
          serialNumber,
          imei,
          status: "REGISTERED",
        },
        select: {
          id: true,
          customerId: true,
          manufacturer: true,
          model: true,
          serialNumber: true,
          imei: true,
          androidVersion: true,
          status: true,
          createdAt: true,
        },
      });
      await transaction.auditLog.create({
        data: {
          businessId: access.actor.businessId,
          actorId: access.actor.userId,
          action: "DEVICE_REGISTERED",
          targetType: "DEVICE",
          targetId: created.id,
        },
      });
      return created;
    });

    return NextResponse.json(device, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const mapped = mapPrismaError(
      error,
      "A device with this serial number is already registered.",
    );
    if (mapped) {
      return errorResponse(mapped.message, mapped.status);
    }
    throw error;
  }
}
