import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { hashPassword } from "@/lib/password";
import { parseBusinessPermissions } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readBoundedJson } from "@/lib/request-body";
import { hasTrustedOrigin } from "@/lib/auth";
import { getTenantActor, type TenantActor } from "@/lib/tenant-api";

export const runtime = "nodejs";

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

async function getBusinessAdmin(
  request: NextRequest,
): Promise<
  | { ok: true; actor: TenantActor }
  | { ok: false; response: NextResponse }
> {
  const access = await getTenantActor(request, "business.settings");
  if (!access.ok) {
    return {
      ok: false,
      response: errorResponse(
        access.status === 401 ? "Authentication required." : "Forbidden.",
        access.status,
      ),
    };
  }
  if (access.actor.role !== "BUSINESS_ADMIN") {
    return {
      ok: false,
      response: errorResponse(
        "Business administrator access is required.",
        403,
      ),
    };
  }
  return { ok: true, actor: access.actor };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const access = await getBusinessAdmin(request);
  if (!access.ok) {
    return access.response;
  }

  const staff = await prisma.user.findMany({
    where: {
      businessId: access.actor.businessId,
      role: "BUSINESS_STAFF",
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      fullName: true,
      jobTitle: true,
      email: true,
      permissions: true,
      isActive: true,
      createdAt: true,
    },
  });

  return NextResponse.json(
    { staff },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const access = await getBusinessAdmin(request);
  if (!access.ok) {
    return access.response;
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
  if (
    typeof body.value !== "object" ||
    body.value === null ||
    Array.isArray(body.value)
  ) {
    return errorResponse("Request body must be an object.", 400);
  }

  const input = body.value as {
    fullName?: unknown;
    jobTitle?: unknown;
    email?: unknown;
    password?: unknown;
    permissions?: unknown;
  };
  if (
    typeof input.fullName !== "string" ||
    typeof input.email !== "string" ||
    typeof input.password !== "string" ||
    (input.jobTitle !== undefined && typeof input.jobTitle !== "string")
  ) {
    return errorResponse("Staff account fields are invalid.", 400);
  }

  const fullName = input.fullName.trim();
  const jobTitle =
    typeof input.jobTitle === "string" ? input.jobTitle.trim() || null : null;
  const email = input.email.trim().toLowerCase();
  const permissions = parseBusinessPermissions(input.permissions);
  if (
    fullName.length < 2 ||
    fullName.length > 120 ||
    (jobTitle !== null && jobTitle.length > 80) ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    input.password.length < 12 ||
    input.password.length > 128 ||
    permissions === null
  ) {
    return errorResponse("Staff account fields are invalid.", 400);
  }

  const passwordHash = await hashPassword(input.password);
  try {
    const user = await prisma.$transaction(async (transaction) => {
      const created = await transaction.user.create({
        data: {
          businessId: access.actor.businessId,
          email,
          passwordHash,
          role: "BUSINESS_STAFF",
          fullName,
          jobTitle,
          permissions,
        },
        select: {
          id: true,
          fullName: true,
          jobTitle: true,
          email: true,
          permissions: true,
          isActive: true,
          createdAt: true,
        },
      });
      await transaction.auditLog.create({
        data: {
          businessId: access.actor.businessId,
          actorId: access.actor.userId,
          action: "BUSINESS_STAFF_CREATED",
          targetType: "BUSINESS_STAFF",
          targetId: created.id,
        },
      });
      return created;
    });

    return NextResponse.json(user, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return errorResponse("An account already uses that email address.", 409);
    }
    throw error;
  }
}
