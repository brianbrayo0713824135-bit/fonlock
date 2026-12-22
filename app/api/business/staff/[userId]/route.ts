import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { hashPassword } from "@/lib/password";
import { parseBusinessPermissions } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readBoundedJson } from "@/lib/request-body";
import { hasTrustedOrigin } from "@/lib/auth";
import { getTenantActor } from "@/lib/tenant-api";

export const runtime = "nodejs";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type RouteContext = { params: Promise<{ userId: string }> };

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(
  request: NextRequest,
  routeContext: RouteContext,
): Promise<NextResponse> {
  const access = await getTenantActor(request, "business.settings");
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

  const { userId } = await routeContext.params;
  if (!UUID_PATTERN.test(userId)) {
    return errorResponse("Staff account is invalid.", 400);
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
    permissions?: unknown;
    isActive?: unknown;
    password?: unknown;
  };
  const hasFullName = input.fullName !== undefined;
  const hasJobTitle = input.jobTitle !== undefined;
  const hasPermissions = input.permissions !== undefined;
  const hasActive = input.isActive !== undefined;
  const hasPassword = input.password !== undefined;
  if (
    (!hasFullName && !hasJobTitle && !hasPermissions && !hasActive && !hasPassword) ||
    (hasFullName &&
      (typeof input.fullName !== "string" ||
        input.fullName.trim().length < 2 ||
        input.fullName.trim().length > 120)) ||
    (hasJobTitle &&
      input.jobTitle !== null &&
      (typeof input.jobTitle !== "string" ||
        input.jobTitle.trim().length > 80)) ||
    (hasActive && typeof input.isActive !== "boolean") ||
    (hasPassword &&
      (typeof input.password !== "string" ||
        input.password.length < 12 ||
        input.password.length > 128))
  ) {
    return errorResponse("Staff account fields are invalid.", 400);
  }

  const permissions = hasPermissions
    ? parseBusinessPermissions(input.permissions)
    : undefined;
  if (permissions === null) {
    return errorResponse("Staff permissions are invalid.", 400);
  }

  const fullName =
    typeof input.fullName === "string" ? input.fullName.trim() : undefined;
  const jobTitle =
    input.jobTitle === null
      ? null
      : typeof input.jobTitle === "string"
        ? input.jobTitle.trim() || null
        : undefined;
  const isActive =
    typeof input.isActive === "boolean" ? input.isActive : undefined;
  const passwordHash =
    typeof input.password === "string"
      ? await hashPassword(input.password)
      : undefined;
  const now = new Date();
  const result = await prisma.$transaction(async (transaction) => {
    const existing = await transaction.user.findFirst({
      where: {
        id: userId,
        businessId: access.actor.businessId,
        role: "BUSINESS_STAFF",
      },
      select: { id: true, isActive: true },
    });
    if (!existing) {
      return null;
    }

    const data: Prisma.UserUpdateManyMutationInput = {};
    if (fullName !== undefined) {
      data.fullName = fullName;
    }
    if (hasJobTitle) {
      data.jobTitle = jobTitle ?? null;
    }
    if (permissions !== undefined) {
      data.permissions = permissions;
    }
    if (isActive !== undefined) {
      data.isActive = isActive;
    }
    if (passwordHash !== undefined) {
      data.passwordHash = passwordHash;
    }
    const updated = await transaction.user.updateMany({
      where: {
        id: existing.id,
        businessId: access.actor.businessId,
        role: "BUSINESS_STAFF",
      },
      data,
    });
    if (updated.count !== 1) {
      return null;
    }

    if (isActive === false || passwordHash !== undefined) {
      await transaction.session.updateMany({
        where: { userId: existing.id, revokedAt: null },
        data: { revokedAt: now },
      });
    }

    const action =
      isActive === false && existing.isActive
        ? "BUSINESS_STAFF_SUSPENDED"
        : isActive === true && !existing.isActive
          ? "BUSINESS_STAFF_REACTIVATED"
          : "BUSINESS_STAFF_UPDATED";
    await transaction.auditLog.create({
      data: {
        businessId: access.actor.businessId,
        actorId: access.actor.userId,
        action,
        targetType: "BUSINESS_STAFF",
        targetId: existing.id,
      },
    });

    return transaction.user.findUnique({
      where: { id: existing.id },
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
  });
  if (!result) {
    return errorResponse("Staff account not found.", 404);
  }

  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
