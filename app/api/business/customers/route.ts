import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/auth";
import { getTenantActor } from "@/lib/tenant-api";
import { prisma } from "@/lib/prisma";
import { parseCustomerInputWithError } from "@/lib/customer";
import { hashPassword } from "@/lib/password";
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
  const access = await getTenantActor(request, "customers.read");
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

  const customers = await prisma.customer.findMany({
    where: { businessId: access.actor.businessId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      reference: true,
      createdAt: true,
    },
  });
  const hasMore = customers.length > PAGE_SIZE;
  const page = customers.slice(0, PAGE_SIZE);

  return NextResponse.json(
    {
      customers: page,
      nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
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
  const parsedCustomer = parseCustomerInputWithError(result.value);
  if (!parsedCustomer.ok) {
    return errorResponse(parsedCustomer.error, 400);
  }
  const customerInput = parsedCustomer.data;
  const accountPassword =
    typeof (result.value as Record<string, unknown>).accountPassword === "string"
      ? ((result.value as Record<string, unknown>).accountPassword as string)
      : null;
  if (accountPassword !== null && (!customerInput.email || accountPassword.length < 12)) {
    return errorResponse("A customer account password requires email and at least 12 characters.", 400);
  }
  const passwordHash = accountPassword ? await hashPassword(accountPassword) : null;

  try {
    const duplicate = await prisma.customer.findFirst({
      where: {
        businessId: access.actor.businessId,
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
          ? "A customer with this phone number already exists."
          : "A customer with this email address already exists.";
      return errorResponse(reason, 409);
    }

    const reference = `CUS-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
    const customer = await prisma.$transaction(async (transaction) => {
      const created = await transaction.customer.create({
        data: {
          businessId: access.actor.businessId,
          ...customerInput,
          ...(passwordHash ? { passwordHash } : {}),
          reference,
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
      await transaction.auditLog.create({
        data: {
          businessId: access.actor.businessId,
          actorId: access.actor.userId,
          action: "CUSTOMER_CREATED",
          targetType: "CUSTOMER",
          targetId: created.id,
        },
      });
      return created;
    });

    return NextResponse.json(customer, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const mapped = mapPrismaError(
      error,
      "A customer with those details already exists.",
    );
    if (mapped) {
      return errorResponse(mapped.message, mapped.status);
    }
    throw error;
  }
}
