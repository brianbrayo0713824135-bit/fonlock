import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { getTenantActor } from "@/lib/tenant-api";
import { hasTrustedOrigin } from "@/lib/auth";
import {
  hashAgreementInvitationToken,
  isAgreementInvitationToken,
} from "@/lib/agreement-invitation";
import { authenticateDeviceRequest } from "@/lib/device-api";
import {
  formatKesCents,
  parseKesAmount,
  summarizeRepaymentSchedule,
} from "@/lib/finance";
import {
  createCallbackToken,
  createPaymentCallbackUrl,
  getMpesaAccessToken,
  getMpesaConfig,
  hashCallbackToken,
  MpesaConfigurationError,
  normalizeKenyanPhone,
  requestStkPush,
} from "@/lib/mpesa";
import { prisma } from "@/lib/prisma";
import { readBoundedJson } from "@/lib/request-body";

export const runtime = "nodejs";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type RouteContext = {
  params: Promise<{ agreementId: string }>;
};

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function paymentResponse(
  body: Record<string, string>,
  status: number,
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(
  request: NextRequest,
  routeContext: RouteContext,
): Promise<NextResponse> {
  const { agreementId } = await routeContext.params;
  if (!UUID_PATTERN.test(agreementId)) {
    return errorResponse("Agreement ID is invalid.", 400);
  }

  const access = await getTenantActor(request, "payments.write");
  let businessId: string;
  let actorId: string | null;
  let deviceCredentialId: string | null = null;
  let deviceId: string | null = null;
  if (access.ok) {
    businessId = access.actor.businessId;
    actorId = access.actor.userId;
  } else if (access.status === 403) {
    return errorResponse("Forbidden.", 403);
  } else {
    const bearerToken = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(
      request.headers.get("authorization") ?? "",
    )?.[1];
    if (!bearerToken || !isAgreementInvitationToken(bearerToken)) {
      return errorResponse("Authentication required.", 401);
    }

    const invitation = await prisma.agreementInvitation.findUnique({
      where: { tokenHash: hashAgreementInvitationToken(bearerToken) },
      select: {
        businessId: true,
        agreementId: true,
        expiresAt: true,
        revokedAt: true,
        agreement: {
          select: { status: true, customerAcceptedAt: true },
        },
      },
    });
    if (invitation) {
      if (
        invitation.agreementId !== agreementId ||
        invitation.revokedAt !== null ||
        invitation.expiresAt <= new Date() ||
        invitation.agreement.status !== "ACTIVE" ||
        invitation.agreement.customerAcceptedAt === null
      ) {
        return errorResponse("A valid customer portal link is required.", 401);
      }
      businessId = invitation.businessId;
      actorId = null;
    } else {
      const deviceAuthentication = await authenticateDeviceRequest(request);
      if (!deviceAuthentication.ok) {
        return errorResponse(
          deviceAuthentication.error,
          deviceAuthentication.status,
        );
      }
      const deviceAgreement = await prisma.financingAgreement.findFirst({
        where: {
          id: agreementId,
          businessId: deviceAuthentication.businessId,
          deviceId: deviceAuthentication.deviceId,
          status: "ACTIVE",
          customerAcceptedAt: { not: null },
        },
        select: { id: true },
      });
      if (!deviceAgreement) {
        return errorResponse("The agreement is not available for this device.", 401);
      }
      businessId = deviceAuthentication.businessId;
      actorId = null;
      deviceCredentialId = deviceAuthentication.credentialId;
      deviceId = deviceAuthentication.deviceId;
    }
  }
  if (deviceCredentialId === null && !hasTrustedOrigin(request)) {
    return errorResponse("Request origin is not allowed.", 403);
  }

  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  if (
    idempotencyKey.length < 8 ||
    idempotencyKey.length > 128 ||
    !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey)
  ) {
    return errorResponse("A valid Idempotency-Key header is required.", 400);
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
  if (
    typeof result.value !== "object" ||
    result.value === null ||
    Array.isArray(result.value)
  ) {
    return errorResponse("Request body must be an object.", 400);
  }

  const input = result.value as { phone?: unknown; amount?: unknown };
  const amountCents = parseKesAmount(input.amount);
  const phone = normalizeKenyanPhone(input.phone);
  if (phone === null || amountCents === null) {
    return errorResponse("Phone number and amount are invalid.", 400);
  }
  if (
    amountCents < 100n ||
    amountCents % 100n !== 0n
  ) {
    return errorResponse(
      "Use a Kenyan mobile number and an amount in whole KES.",
      400,
    );
  }

  const existingPayment = await prisma.payment.findUnique({
    where: {
      businessId_idempotencyKey: {
        businessId,
        idempotencyKey,
      },
    },
    select: {
      id: true,
      agreementId: true,
      amount: true,
      payerPhone: true,
      status: true,
    },
  });
  if (existingPayment) {
    if (
      existingPayment.agreementId !== agreementId ||
      existingPayment.payerPhone !== phone ||
      existingPayment.amount.toFixed(2) !== formatKesCents(amountCents)
    ) {
      return errorResponse(
        "Idempotency-Key was already used for a different payment request.",
        409,
      );
    }
    return paymentResponse(
      { paymentId: existingPayment.id, status: existingPayment.status },
      existingPayment.status === "PENDING" ? 202 : 200,
    );
  }

  const agreement = await prisma.financingAgreement.findFirst({
    where: {
      id: agreementId,
      businessId,
    },
    select: {
      id: true,
      agreementNumber: true,
      financedAmount: true,
      status: true,
      customerAcceptedAt: true,
    },
  });
  if (!agreement) {
    return errorResponse("Agreement not found.", 404);
  }
  if (agreement.status !== "ACTIVE" || agreement.customerAcceptedAt === null) {
    return errorResponse(
      "The agreement must be active and accepted before payment.",
      409,
    );
  }

  let config;
  try {
    config = getMpesaConfig();
  } catch (error) {
    if (error instanceof MpesaConfigurationError) {
      return errorResponse("M-Pesa is not configured for this environment.", 503);
    }
    throw error;
  }

  let accessToken: string;
  try {
    accessToken = await getMpesaAccessToken(config);
  } catch (error) {
    console.error("M-Pesa authentication could not be completed.", error);
    return errorResponse("M-Pesa is temporarily unavailable.", 503);
  }

  const callbackToken = createCallbackToken();
  const callbackUrl = createPaymentCallbackUrl(config, callbackToken);
  const paymentId = randomUUID();
  let payment;
  try {
    payment = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT "id"
        FROM "FinancingAgreement"
        WHERE "id" = ${agreementId}::uuid
          AND "businessId" = ${businessId}::uuid
        FOR UPDATE
      `);
      if (deviceCredentialId !== null && deviceId !== null) {
        const credentialUpdate =
          await transaction.deviceCredential.updateMany({
            where: {
              id: deviceCredentialId,
              businessId,
              deviceId,
              revokedAt: null,
            },
            data: { lastUsedAt: new Date() },
          });
        if (credentialUpdate.count !== 1) {
          return { kind: "credential-revoked" as const };
        }
      }
      const lockedAgreement = await transaction.financingAgreement.findFirst({
        where: {
          id: agreementId,
          businessId,
          status: "ACTIVE",
          customerAcceptedAt: { not: null },
        },
        select: { financedAmount: true },
      });
      if (!lockedAgreement) {
        return { kind: "agreement-inactive" as const };
      }

      const pendingPayment = await transaction.payment.findFirst({
        where: {
          businessId,
          agreementId,
          status: "PENDING",
        },
        select: { id: true },
      });
      if (pendingPayment) {
        return { kind: "payment-pending" as const };
      }

      const reserved = await transaction.payment.aggregate({
        where: {
          businessId,
          agreementId,
          status: { in: ["PENDING", "CONFIRMED"] },
        },
        _sum: { amount: true },
      });
      const financedCents = parseKesAmount(
        lockedAgreement.financedAmount.toFixed(2),
      );
      const reservedCents = parseKesAmount(
        (reserved._sum.amount ?? new Prisma.Decimal(0)).toFixed(2),
      );
      if (financedCents === null || reservedCents === null) {
        throw new Error("Stored financing amounts are invalid.");
      }
      const instalments = await transaction.instalment.findMany({
        where: {
          businessId,
          agreementId,
        },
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
      });
      const repayment = summarizeRepaymentSchedule(
        financedCents,
        instalments.map((instalment) => {
          const amount = parseKesAmount(instalment.amount.toFixed(2));
          const paid = instalment.allocations.reduce(
            (allocated, allocation) => {
              const allocationCents = parseKesAmount(
                allocation.amount.toFixed(2),
              );
              if (allocationCents === null) {
                throw new Error("Stored instalment allocation is invalid.");
              }
              return allocated + allocationCents;
            },
            0n,
          );
          if (amount === null || paid > amount) {
            throw new Error("Stored instalment balance is invalid.");
          }
          return {
            sequence: instalment.sequence,
            amountCents: amount,
            paidCents: paid,
            dueAt: instalment.dueAt,
            waived: instalment.status === "WAIVED",
          };
        }),
      );
      const unreservedCents =
        financedCents > reservedCents ? financedCents - reservedCents : 0n;
      const collectibleCents =
        repayment.outstandingCents < unreservedCents
          ? repayment.outstandingCents
          : unreservedCents;
      if (
        collectibleCents === 0n ||
        amountCents > collectibleCents
      ) {
        return { kind: "balance-exceeded" as const };
      }

      const created = await transaction.payment.create({
        data: {
          id: paymentId,
          businessId,
          agreementId,
          amount: new Prisma.Decimal(formatKesCents(amountCents)),
          currency: "KES",
          provider: "MPESA",
          idempotencyKey,
          payerPhone: phone,
          callbackSecretHash: hashCallbackToken(callbackToken),
          status: "PENDING",
        },
      });
      await transaction.auditLog.create({
        data: {
          businessId,
          actorId,
          action: "MPESA_STK_REQUESTED",
          targetType: "PAYMENT",
          targetId: created.id,
        },
      });
      return { kind: "created" as const, payment: created };
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const racedPayment = await prisma.payment.findUnique({
        where: {
          businessId_idempotencyKey: {
            businessId,
            idempotencyKey,
          },
        },
        select: {
          id: true,
          agreementId: true,
          amount: true,
          payerPhone: true,
          status: true,
        },
      });
      if (!racedPayment) {
        throw error;
      }
      if (
        racedPayment.agreementId !== agreementId ||
        racedPayment.payerPhone !== phone ||
        racedPayment.amount.toFixed(2) !== formatKesCents(amountCents)
      ) {
        return errorResponse(
          "Idempotency-Key was already used for a different payment request.",
          409,
        );
      }
      return paymentResponse(
        { paymentId: racedPayment.id, status: racedPayment.status },
        racedPayment.status === "PENDING" ? 202 : 200,
      );
    }
    throw error;
  }
  if (payment.kind === "agreement-inactive") {
    return errorResponse(
      "The agreement must be active and accepted before payment.",
      409,
    );
  }
  if (payment.kind === "credential-revoked") {
    return errorResponse("Device credential is invalid or revoked.", 401);
  }
  if (payment.kind === "balance-exceeded") {
    return errorResponse("Payment amount exceeds the outstanding balance.", 422);
  }
  if (payment.kind === "payment-pending") {
    return errorResponse(
      "A payment request is already pending for this agreement.",
      409,
    );
  }

  let stkResult;
  try {
    stkResult = await requestStkPush(config, accessToken, {
      phone,
      amountKes: Number(amountCents / 100n),
      accountReference: agreement.agreementNumber
        .replace(/[^A-Z0-9]/gi, "")
        .slice(0, 12),
      callbackUrl,
    });
  } catch (error) {
    console.error("M-Pesa STK request outcome is pending reconciliation.", error);
    return paymentResponse(
      {
        paymentId: payment.payment.id,
        status: "PENDING",
        message:
          "The request outcome is not yet known. Check this payment before retrying.",
      },
      202,
    );
  }

  if (!stkResult.accepted) {
    await prisma.$transaction(async (transaction) => {
      await transaction.payment.updateMany({
        where: { id: payment.payment.id, status: "PENDING" },
        data: { status: "FAILED" },
      });
      await transaction.auditLog.create({
        data: {
          businessId,
          actorId,
          action: "MPESA_STK_REJECTED",
          targetType: "PAYMENT",
          targetId: payment.payment.id,
        },
      });
    });
    return errorResponse("M-Pesa did not accept the payment request.", 502);
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.payment.updateMany({
      where: { id: payment.payment.id, status: "PENDING" },
      data: {
        providerRequestId: stkResult.merchantRequestId,
        checkoutRequestId: stkResult.checkoutRequestId,
      },
    });
    await transaction.auditLog.create({
      data: {
        businessId,
        actorId,
        action: "MPESA_STK_ACCEPTED",
        targetType: "PAYMENT",
        targetId: payment.payment.id,
      },
    });
  });

  const latestPayment = await prisma.payment.findUnique({
    where: { id: payment.payment.id },
    select: { status: true },
  });
  if (!latestPayment) {
    throw new Error("Payment disappeared after the STK request.");
  }
  return paymentResponse(
    { paymentId: payment.payment.id, status: latestPayment.status },
    latestPayment.status === "PENDING" ? 202 : 200,
  );
}
