import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/auth";
import { parseCustomerInputWithError } from "@/lib/customer";
import { hashPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { mapPrismaError } from "@/lib/prisma-errors";
import { readBoundedJson } from "@/lib/request-body";
import { getTenantActor } from "@/lib/tenant-api";

export const runtime = "nodejs";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type RouteContext = {
  params: Promise<{ customerId: string }>;
};

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function PUT(
  request: NextRequest,
  routeContext: RouteContext,
): Promise<NextResponse> {
  const access = await getTenantActor(request, "customers.write");
  if (!access.ok) {
    return errorResponse(
      access.status === 401 ? "Authentication required." : "Forbidden.",
      access.status,
    );
  }
  if (!hasTrustedOrigin(request)) {
    return errorResponse("Request origin is not allowed.", 403);
  }

  const { customerId } = await routeContext.params;
  if (!UUID_PATTERN.test(customerId)) {
    return errorResponse("Customer ID is invalid.", 400);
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
  const parsedCustomer = parseCustomerInputWithError(body.value);
  if (!parsedCustomer.ok) {
    return errorResponse(parsedCustomer.error, 400);
  }
  const customerInput = parsedCustomer.data;
  const accountPassword =
    typeof (body.value as Record<string, unknown>).accountPassword === "string"
      ? ((body.value as Record<string, unknown>).accountPassword as string)
      : null;
  if (accountPassword !== null && (!customerInput.email || accountPassword.length < 12)) {
    return errorResponse("A customer account password requires email and at least 12 characters.", 400);
  }
  const passwordHash = accountPassword ? await hashPassword(accountPassword) : undefined;

  try {
    const duplicate = await prisma.customer.findFirst({
      where: {
        businessId: access.actor.businessId,
        id: { not: customerId },
        OR: [
          { phone: customerInput.phone },
          ...(customerInput.email ? [{ email: customerInput.email }] : []),
        ],
      },
      select: { phone: true, email: true },
    });
    if (duplicate) {
      const reason =
        duplicate.phone === customerInput.phone
          ? "Another customer already uses this phone number."
          : "Another customer already uses this email address.";
      return errorResponse(reason, 409);
    }

    const result = await prisma.$transaction(async (transaction) => {
      const updated = await transaction.customer.updateMany({
        where: {
          id: customerId,
          businessId: access.actor.businessId,
        },
        data: { ...customerInput, ...(passwordHash ? { passwordHash } : {}) },
      });
      if (updated.count !== 1) {
        return null;
      }

      await transaction.auditLog.create({
        data: {
          businessId: access.actor.businessId,
          actorId: access.actor.userId,
          action: "CUSTOMER_UPDATED",
          targetType: "CUSTOMER",
          targetId: customerId,
        },
      });
      return transaction.customer.findFirst({
        where: {
          id: customerId,
          businessId: access.actor.businessId,
        },
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          reference: true,
          createdAt: true,
        },
      });
    });
    if (!result) {
      return errorResponse("Customer not found.", 404);
    }

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const mapped = mapPrismaError(
      error,
      "Another customer already uses those details.",
    );
    if (mapped) {
      return errorResponse(mapped.message, mapped.status);
    }
    throw error;
  }
}
