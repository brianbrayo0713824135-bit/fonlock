import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/auth";
import { getTenantActor } from "@/lib/tenant-api";
import { prisma } from "@/lib/prisma";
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
  };
  if (
    typeof input.customerId !== "string" ||
    typeof input.manufacturer !== "string" ||
    typeof input.model !== "string" ||
    (input.androidVersion !== undefined &&
      typeof input.androidVersion !== "string") ||
    (input.serialNumber !== undefined &&
      typeof input.serialNumber !== "string")
  ) {
    return errorResponse("Device fields are invalid.", 400);
  }

  const customerId = input.customerId;
  const manufacturer = input.manufacturer.trim();
  const model = input.model.trim();
  const androidVersion =
    typeof input.androidVersion === "string"
      ? input.androidVersion.trim()
      : null;
  const serialNumber =
    typeof input.serialNumber === "string"
      ? input.serialNumber.trim() || null
      : null;
  if (
    !UUID_PATTERN.test(customerId) ||
    manufacturer.length < 1 ||
    manufacturer.length > 80 ||
    model.length < 1 ||
    model.length > 120 ||
    (androidVersion !== null && androidVersion.length > 32) ||
    (serialNumber !== null && serialNumber.length > 128)
  ) {
    return errorResponse("Device fields are invalid.", 400);
  }

  const customer = await prisma.customer.findFirst({
    where: { id: customerId, businessId: access.actor.businessId },
    select: { id: true },
  });
  if (!customer) {
    return errorResponse("Customer not found.", 404);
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
        status: "REGISTERED",
      },
      select: {
        id: true,
        customerId: true,
        manufacturer: true,
        model: true,
        serialNumber: true,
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
}
