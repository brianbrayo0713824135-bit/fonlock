import { NextRequest, NextResponse } from "next/server";
import {
  AGREEMENT_CONSENT_TEXT,
  AGREEMENT_CONSENT_VERSION,
  hashAgreementInvitationToken,
  isAgreementInvitationToken,
} from "@/lib/agreement-invitation";
import {
  formatKesCents,
  getInstalmentDisplayStatus,
  parseKesAmount,
  summarizeRepaymentSchedule,
} from "@/lib/finance";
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
          gracePeriodDays: true,
          status: true,
          customerAcceptedAt: true,
          customerConsentVersion: true,
          customer: { select: { fullName: true } },
          business: { select: { name: true, phone: true } },
          device: { select: { manufacturer: true, model: true } },
          instalments: {
            orderBy: { sequence: "asc" },
            select: {
              sequence: true,
              amount: true,
              dueAt: true,
              status: true,
              allocations: {
                where: { payment: { status: "CONFIRMED" } },
                select: { amount: true },
              },
            },
          },
          payments: {
            orderBy: { createdAt: "desc" },
            take: 20,
            select: {
              id: true,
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
  const financedCents = parseKesAmount(agreement.financedAmount.toFixed(2));
  if (financedCents === null) {
    throw new Error("Stored financed amount is invalid.");
  }
  const instalments = agreement.instalments.map((instalment) => {
    const amountCents = parseKesAmount(instalment.amount.toFixed(2));
    const paidCents = instalment.allocations.reduce((total, allocation) => {
      const allocationCents = parseKesAmount(allocation.amount.toFixed(2));
      if (allocationCents === null) {
        throw new Error("Stored instalment allocation is invalid.");
      }
      return total + allocationCents;
    }, 0n);
    if (amountCents === null) {
      throw new Error("Stored instalment amount is invalid.");
    }
    return {
      sequence: instalment.sequence,
      amountCents,
      paidCents,
      dueAt: instalment.dueAt,
      waived: instalment.status === "WAIVED",
      status:
        agreement.status === "ACTIVE"
          ? getInstalmentDisplayStatus(
              amountCents,
              paidCents,
              instalment.dueAt,
              agreement.gracePeriodDays,
              instalment.status === "WAIVED",
            )
          : instalment.status,
    };
  });
  const summary = summarizeRepaymentSchedule(
    financedCents,
    instalments.map((instalment) => ({
      sequence: instalment.sequence,
      amountCents: instalment.amountCents,
      paidCents: instalment.paidCents,
      dueAt: instalment.dueAt,
      waived: instalment.waived,
    })),
  );
  const nextInstalment = summary.nextInstalment
    ? instalments.find(
        (instalment) =>
          instalment.sequence === summary.nextInstalment?.sequence,
      ) ?? null
    : null;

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
        balance: {
          paid: formatKesCents(summary.paidCents),
          outstanding: formatKesCents(summary.outstandingCents),
          waived: formatKesCents(summary.waivedCents),
          progressPercent: summary.progressPercent,
        },
        nextInstalment: nextInstalment
          ? {
              sequence: nextInstalment.sequence,
              amount: formatKesCents(nextInstalment.amountCents),
              paidAmount: formatKesCents(nextInstalment.paidCents),
              remainingAmount: formatKesCents(
                nextInstalment.amountCents - nextInstalment.paidCents,
              ),
              dueAt: nextInstalment.dueAt.toISOString(),
              status: nextInstalment.status,
            }
          : null,
        frequency: agreement.frequency,
        gracePeriodDays: agreement.gracePeriodDays,
        startsAt: agreement.startsAt.toISOString(),
        endsAt: agreement.endsAt?.toISOString() ?? null,
        status: agreement.status,
        acceptedAt: agreement.customerAcceptedAt?.toISOString() ?? null,
        consentVersion: agreement.customerConsentVersion,
        customerName: agreement.customer.fullName,
        businessName: agreement.business.name,
        businessPhone: agreement.business.phone,
        device: agreement.device,
        instalments: instalments.map((instalment) => ({
          sequence: instalment.sequence,
          amount: formatKesCents(instalment.amountCents),
          paidAmount: formatKesCents(instalment.paidCents),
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
