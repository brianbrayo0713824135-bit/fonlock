import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/auth";
import {
  AGREEMENT_CONSENT_VERSION,
  hashAgreementInvitationToken,
  isAgreementInvitationToken,
} from "@/lib/agreement-invitation";
import { prisma } from "@/lib/prisma";
import { readBoundedJson } from "@/lib/request-body";

export const runtime = "nodejs";

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

type RouteContext = {
  params: Promise<{ token: string }>;
};

export async function POST(
  request: NextRequest,
  routeContext: RouteContext,
): Promise<NextResponse> {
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
  const input = body.value as { consent?: unknown; consentVersion?: unknown };
  if (
    input.consent !== true ||
    input.consentVersion !== AGREEMENT_CONSENT_VERSION
  ) {
    return errorResponse("Explicit agreement consent is required.", 400);
  }

  const { token } = await routeContext.params;
  if (!isAgreementInvitationToken(token)) {
    return errorResponse("Invitation not found.", 404);
  }

  const invitation = await prisma.agreementInvitation.findUnique({
    where: { tokenHash: hashAgreementInvitationToken(token) },
    select: {
      id: true,
      businessId: true,
      agreementId: true,
      expiresAt: true,
      acceptedAt: true,
      revokedAt: true,
    },
  });
  if (!invitation || invitation.revokedAt !== null) {
    return errorResponse("Invitation not found.", 404);
  }
  if (invitation.expiresAt <= new Date()) {
    return errorResponse("This agreement link has expired. Ask the business to send a new one.", 410);
  }

  const result = await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT "id"
      FROM "AgreementInvitation"
      WHERE "id" = ${invitation.id}::uuid
      FOR UPDATE
    `);
    await transaction.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT "id"
      FROM "FinancingAgreement"
      WHERE "id" = ${invitation.agreementId}::uuid
        AND "businessId" = ${invitation.businessId}::uuid
      FOR UPDATE
    `);

    const currentInvitation = await transaction.agreementInvitation.findUnique({
      where: { id: invitation.id },
      select: {
        acceptedAt: true,
        revokedAt: true,
        expiresAt: true,
      },
    });
    const agreement = await transaction.financingAgreement.findFirst({
      where: {
        id: invitation.agreementId,
        businessId: invitation.businessId,
      },
      select: { status: true, customerAcceptedAt: true },
    });
    if (
      !currentInvitation ||
      currentInvitation.revokedAt !== null ||
      currentInvitation.expiresAt <= new Date() ||
      !agreement
    ) {
      return { status: "unavailable" as const };
    }
    if (currentInvitation.acceptedAt !== null) {
      return agreement.status === "ACTIVE" && agreement.customerAcceptedAt
        ? {
            status: "already-accepted" as const,
            acceptedAt: agreement.customerAcceptedAt,
          }
        : { status: "unavailable" as const };
    }
    if (agreement.status !== "DRAFT") {
      return { status: "unavailable" as const };
    }

    const acceptedAt = new Date();
    await transaction.agreementInvitation.update({
      where: { id: invitation.id },
      data: { acceptedAt },
    });
    await transaction.financingAgreement.update({
      where: { id: invitation.agreementId },
      data: {
        status: "ACTIVE",
        customerAcceptedAt: acceptedAt,
        customerConsentVersion: AGREEMENT_CONSENT_VERSION,
      },
    });
    await transaction.auditLog.create({
      data: {
        businessId: invitation.businessId,
        action: "AGREEMENT_ACCEPTED_BY_CUSTOMER",
        targetType: "FINANCING_AGREEMENT",
        targetId: invitation.agreementId,
      },
    });
    return { status: "accepted" as const, acceptedAt };
  });

  if (result.status === "unavailable") {
    return errorResponse("This agreement is no longer available for acceptance.", 409);
  }
  return NextResponse.json(
    { status: result.status, acceptedAt: result.acceptedAt.toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
