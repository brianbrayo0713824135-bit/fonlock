import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import {
  AGREEMENT_CONSENT_TEXT,
  AGREEMENT_CONSENT_VERSION,
  hashAgreementInvitationToken,
  isAgreementInvitationToken,
} from "@/lib/agreement-invitation";
import { prisma } from "@/lib/prisma";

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

export async function GET(
  _request: NextRequest,
  routeContext: RouteContext,
): Promise<NextResponse> {
  const { token } = await routeContext.params;
  if (!isAgreementInvitationToken(token)) {
    return errorResponse("Invitation not found.", 404);
  }

  const invitation = await prisma.agreementInvitation.findUnique({
    where: { tokenHash: hashAgreementInvitationToken(token) },
    select: {
      expiresAt: true,
      acceptedAt: true,
      revokedAt: true,
      agreement: {
        select: {
          id: true,
          agreementNumber: true,
          originalPrice: true,
          deposit: true,
          financedAmount: true,
          instalmentAmount: true,
          frequency: true,
          startsAt: true,
          endsAt: true,
          status: true,
          customerAcceptedAt: true,
          customerConsentVersion: true,
          customer: { select: { fullName: true } },
          business: { select: { name: true } },
          device: { select: { manufacturer: true, model: true } },
          instalments: {
            orderBy: { sequence: "asc" },
            select: {
              sequence: true,
              amount: true,
              dueAt: true,
              status: true,
              allocations: { select: { amount: true } },
            },
          },
          payments: {
            orderBy: { createdAt: "desc" },
            take: 20,
            select: {
              amount: true,
              status: true,
              providerReference: true,
              createdAt: true,
              confirmedAt: true,
            },
          },
        },
      },
    },
  });
  if (!invitation || invitation.revokedAt !== null) {
    return errorResponse("Invitation not found.", 404);
  }
  if (invitation.expiresAt <= new Date()) {
    return errorResponse("This agreement link has expired. Ask the business to send a new one.", 410);
  }

  const agreement = invitation.agreement;
  return NextResponse.json(
    {
      invitation: {
        expiresAt: invitation.expiresAt.toISOString(),
        acceptedAt: invitation.acceptedAt?.toISOString() ?? null,
      },
      agreement: {
        id: agreement.id,
        agreementNumber: agreement.agreementNumber,
        originalPrice: agreement.originalPrice.toFixed(2),
        deposit: agreement.deposit.toFixed(2),
        financedAmount: agreement.financedAmount.toFixed(2),
        instalmentAmount: agreement.instalmentAmount.toFixed(2),
        frequency: agreement.frequency,
        startsAt: agreement.startsAt.toISOString(),
        endsAt: agreement.endsAt?.toISOString() ?? null,
        status: agreement.status,
        acceptedAt: agreement.customerAcceptedAt?.toISOString() ?? null,
        consentVersion: agreement.customerConsentVersion,
        customerName: agreement.customer.fullName,
        businessName: agreement.business.name,
        device: agreement.device,
        instalments: agreement.instalments.map((instalment) => ({
          sequence: instalment.sequence,
          amount: instalment.amount.toFixed(2),
          paidAmount: instalment.allocations
            .reduce(
              (total, allocation) => total.add(allocation.amount),
              new Prisma.Decimal(0),
            )
            .toFixed(2),
          dueAt: instalment.dueAt.toISOString(),
          status: instalment.status,
        })),
        payments: agreement.payments.map((payment) => ({
          amount: payment.amount.toFixed(2),
          status: payment.status,
          receipt: payment.providerReference,
          createdAt: payment.createdAt.toISOString(),
          confirmedAt: payment.confirmedAt?.toISOString() ?? null,
        })),
      },
      consent: {
        version: AGREEMENT_CONSENT_VERSION,
        text: AGREEMENT_CONSENT_TEXT,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
