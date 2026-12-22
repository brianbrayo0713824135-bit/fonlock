import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/auth";
import { parseBusinessSettingsInput } from "@/lib/business-settings";
import { prisma } from "@/lib/prisma";
import { readBoundedJson } from "@/lib/request-body";
import { getTenantActor } from "@/lib/tenant-api";

export const runtime = "nodejs";

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const access = await getTenantActor(request);
  if (!access.ok) {
    return errorResponse(
      access.status === 401 ? "Authentication required." : "Forbidden.",
      access.status,
    );
  }
  if (access.actor.role !== "BUSINESS_ADMIN") {
    return errorResponse("Business administrator access is required.", 403);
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
  if (body.kind !== "ok") {
    return errorResponse("Request body must be valid JSON.", 400);
  }
  const settings = parseBusinessSettingsInput(body.value);
  if (!settings) {
    return errorResponse("Business settings are invalid.", 400);
  }

  const business = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.business.updateMany({
      where: { id: access.actor.businessId },
      data: settings,
    });
    if (updated.count !== 1) {
      return null;
    }

    await transaction.auditLog.create({
      data: {
        businessId: access.actor.businessId,
        actorId: access.actor.userId,
        action: "BUSINESS_PROFILE_UPDATED",
        targetType: "BUSINESS",
        targetId: access.actor.businessId,
      },
    });
    return transaction.business.findUnique({
      where: { id: access.actor.businessId },
      select: {
        id: true,
        name: true,
        phone: true,
        registrationNumber: true,
      },
    });
  });
  if (!business) {
    return errorResponse("Business not found.", 404);
  }

  return NextResponse.json(business, {
    headers: { "Cache-Control": "no-store" },
  });
}
