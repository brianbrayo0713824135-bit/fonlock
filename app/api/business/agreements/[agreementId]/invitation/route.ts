import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/auth";
import {
  AGREEMENT_INVITATION_TTL_MS,
  createAgreementInvitationToken,
} from "@/lib/agreement-invitation";
import { prisma } from "@/lib/prisma";
import { getTenantActor } from "@/lib/tenant-api";
import { readBoundedJson } from "@/lib/request-body";

export const runtime = "nodejs";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

type RouteContext = {
  params: Promise<{ agreementId: string }>;
};

export async function POST(
  request: NextRequest,
  routeContext: RouteContext,
): Promise<NextResponse> {
  const access = await getTenantActor(request, "agreements.write");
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

  const body = await readBoundedJson(request);
  if (body.kind === "too-large") {
    return errorResponse("Request body is too large.", 413);
  }
  if (
    body.kind !== "ok" ||
    typeof body.value !== "object" ||
    body.value === null ||
    Array.isArray(body.value)
  ) {
    return errorResponse("Request body must be a JSON object.", 400);
  }

  const { agreementId } = await routeContext.params;
  if (!UUID_PATTERN.test(agreementId)) {
    return errorResponse("Agreement ID is invalid.", 400);
  }

  const { token, tokenHash } = createAgreementInvitationToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + AGREEMENT_INVITATION_TTL_MS);
  const invitationId = randomUUID();

  const created = await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "FinancingAgreement"
      WHERE "id" = ${agreementId}::uuid
        AND "businessId" = ${access.actor.businessId}::uuid
      FOR UPDATE
    `;
    const agreement = await transaction.financingAgreement.findFirst({
      where: {
        id: agreementId,
        businessId: access.actor.businessId,
        OR: [
          { status: "DRAFT" },
          { status: "ACTIVE", customerAcceptedAt: { not: null } },
        ],
      },
      select: { id: true },
    });
    if (!agreement) {
      return false;
    }

    await transaction.agreementInvitation.updateMany({
      where: {
        businessId: access.actor.businessId,
        agreementId,
        revokedAt: null,
      },
      data: { revokedAt: now },
    });
    await transaction.agreementInvitation.create({
      data: {
        id: invitationId,
        businessId: access.actor.businessId,
        agreementId,
        tokenHash,
        expiresAt,
      },
    });
    await transaction.auditLog.create({
      data: {
        businessId: access.actor.businessId,
        actorId: access.actor.userId,
        action: "AGREEMENT_ACCEPTANCE_LINK_CREATED",
        targetType: "AGREEMENT_INVITATION",
        targetId: invitationId,
      },
    });
    return true;
  });
  if (!created) {
    const agreement = await prisma.financingAgreement.findFirst({
      where: {
        id: agreementId,
        businessId: access.actor.businessId,
      },
      select: { id: true },
    });
    return agreement
      ? errorResponse("Only draft or customer-accepted active agreements can be shared.", 409)
      : errorResponse("Agreement not found.", 404);
  }

  return NextResponse.json(
    {
      url: `${request.nextUrl.origin}/portal/${token}`,
      expiresAt: expiresAt.toISOString(),
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
