import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, hasTrustedOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readBoundedJson } from "@/lib/request-body";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ businessId: string }>;
};

export async function POST(
  request: NextRequest,
  routeContext: RouteContext,
): Promise<NextResponse> {
  const context = await getAuthContext(request);
  if (!context) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (context.role !== "SUPER_ADMIN" || context.businessId !== null) {
    return NextResponse.json(
      { error: "Forbidden." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!hasTrustedOrigin(request)) {
    return NextResponse.json(
      { error: "Request origin is not allowed." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { businessId } = await routeContext.params;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      businessId,
    )
  ) {
    return NextResponse.json(
      { error: "Business ID is invalid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (
    request.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase() !== "application/json"
  ) {
    return NextResponse.json(
      { error: "Expected an application/json request." },
      { status: 415, headers: { "Cache-Control": "no-store" } },
    );
  }

  const result = await readBoundedJson(request);
  if (result.kind === "too-large") {
    return NextResponse.json(
      { error: "Request body is too large." },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (result.kind === "invalid") {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (
    typeof result.value !== "object" ||
    result.value === null ||
    Array.isArray(result.value)
  ) {
    return NextResponse.json(
      { error: "Request body must be an object." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const status = (result.value as { status?: unknown }).status;
  if (status !== "ACTIVE" && status !== "SUSPENDED") {
    return NextResponse.json(
      { error: "Status must be ACTIVE or SUSPENDED." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const updated = await prisma.$transaction(async (transaction) => {
    const business = await transaction.business.updateMany({
      where: { id: businessId },
      data: { status },
    });
    if (business.count !== 1) {
      return false;
    }

    await transaction.auditLog.create({
      data: {
        businessId,
        actorId: context.userId,
        action: `BUSINESS_${status}`,
        targetType: "BUSINESS",
        targetId: businessId,
      },
    });
    return true;
  });

  if (!updated) {
    return NextResponse.json(
      { error: "Business not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { id: businessId, status },
    { headers: { "Cache-Control": "no-store" } },
  );
}
