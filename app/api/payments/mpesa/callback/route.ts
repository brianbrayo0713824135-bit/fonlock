import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { deviceCommandPayload, signDeviceCommand } from "@/lib/device-management";
import {
  getMpesaAccessToken,
  getMpesaConfig,
  hashCallbackToken,
  MpesaConfigurationError,
  parseStkCallback,
  queryStkStatus,
  verifyCallbackToken,
} from "@/lib/mpesa";
import {
  allocatePaymentAcrossInstalments,
  formatKesCents,
  parseKesAmount,
} from "@/lib/finance";
import { prisma } from "@/lib/prisma";
import { readBoundedJson } from "@/lib/request-body";

export const runtime = "nodejs";

function response(status: number, message?: string): NextResponse {
  return NextResponse.json(
    message ? { error: message } : { received: true },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const keys = request.nextUrl.searchParams.getAll("key");
  if (keys.length !== 1 || !/^[A-Za-z0-9_-]{43}$/.test(keys[0])) {
    return response(404, "Callback not found.");
  }
  if (
    request.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase() !== "application/json"
  ) {
    return response(415, "Expected an application/json request.");
  }

  const body = await readBoundedJson(request);
  if (body.kind === "too-large") {
    return response(413, "Callback body is too large.");
  }
  if (body.kind !== "ok") {
    return response(400, "Callback body must be valid JSON.");
  }
  const callback = parseStkCallback(body.value);
  if (!callback) {
    return response(400, "Callback fields are invalid.");
  }

  const payment = await prisma.payment.findUnique({
    where: { callbackSecretHash: hashCallbackToken(keys[0]) },
    select: {
      id: true,
      businessId: true,
      agreementId: true,
      amount: true,
      currency: true,
      payerPhone: true,
      provider: true,
      providerRequestId: true,
      checkoutRequestId: true,
      callbackSecretHash: true,
    },
  });
  if (
    !payment ||
    payment.provider !== "MPESA" ||
    payment.callbackSecretHash === null ||
    !verifyCallbackToken(keys[0], payment.callbackSecretHash)
  ) {
    return response(404, "Callback not found.");
  }
  if (
    (payment.checkoutRequestId !== null &&
      payment.checkoutRequestId !== callback.checkoutRequestId) ||
    (payment.providerRequestId !== null &&
      payment.providerRequestId !== callback.merchantRequestId)
  ) {
    return response(409, "Callback does not match the payment.");
  }
  if (
    payment.currency !== "KES" ||
    payment.payerPhone === null ||
    (callback.resultCode === "0" &&
      (callback.amountKes === null ||
        callback.receiptNumber === null ||
        callback.phone !== payment.payerPhone ||
        !payment.amount.equals(callback.amountKes)))
  ) {
    return response(409, "Callback payment details do not match.");
  }

  const callbackKey = `${callback.checkoutRequestId}:${callback.resultCode}`;
  const payloadHash = createHash("sha256")
    .update(JSON.stringify(callback))
    .digest("hex");
  const priorCallback = await prisma.paymentCallback.findUnique({
    where: {
      businessId_callbackKey: {
        businessId: payment.businessId,
        callbackKey,
      },
    },
    select: { payloadHash: true },
  });
  if (priorCallback) {
    return priorCallback.payloadHash === payloadHash
      ? response(200)
      : response(409, "Conflicting duplicate callback.");
  }

  let config;
  try {
    config = getMpesaConfig();
  } catch (error) {
    if (error instanceof MpesaConfigurationError) {
      return response(503, "M-Pesa callback verification is not configured.");
    }
    throw error;
  }

  let accessToken: string;
  try {
    accessToken = await getMpesaAccessToken(config);
  } catch (error) {
    console.error("M-Pesa callback authentication failed.", error);
    return response(503, "M-Pesa callback verification is temporarily unavailable.");
  }

  let verifiedStatus;
  try {
    verifiedStatus = await queryStkStatus(
      config,
      accessToken,
      callback.checkoutRequestId,
    );
  } catch (error) {
    console.error("M-Pesa callback status verification failed.", error);
    return response(503, "M-Pesa callback verification is temporarily unavailable.");
  }
  if (verifiedStatus.resultCode === null) {
    return response(503, "M-Pesa payment status is not final yet.");
  }
  if (verifiedStatus.resultCode !== callback.resultCode) {
    return response(503, "M-Pesa payment status does not match the callback yet.");
  }

  try {
    await prisma.$transaction(async (transaction) => {
      const currentPayment = await transaction.payment.findUnique({
        where: { id: payment.id },
        select: {
          status: true,
          checkoutRequestId: true,
          providerRequestId: true,
        },
      });
      if (
        !currentPayment ||
        (currentPayment.checkoutRequestId !== null &&
          currentPayment.checkoutRequestId !== callback.checkoutRequestId) ||
        (currentPayment.providerRequestId !== null &&
          currentPayment.providerRequestId !== callback.merchantRequestId)
      ) {
        throw new Error("Payment changed while its callback was being verified.");
      }

      await transaction.paymentCallback.create({
        data: {
          businessId: payment.businessId,
          paymentId: payment.id,
          callbackKey,
          payloadHash,
          processedAt: new Date(),
        },
      });

      const isSuccessful = callback.resultCode === "0";
      const update = await transaction.payment.updateMany({
        where: { id: payment.id, status: "PENDING" },
        data: {
          checkoutRequestId: callback.checkoutRequestId,
          providerRequestId: callback.merchantRequestId,
          ...(isSuccessful
            ? {
                status: "CONFIRMED" as const,
                providerReference: callback.receiptNumber,
                confirmedAt: new Date(),
              }
            : { status: "FAILED" as const }),
        },
      });

      if (update.count === 1) {
        if (isSuccessful) {
          const paymentCents = parseKesAmount(payment.amount.toFixed(2));
          if (paymentCents === null) {
            throw new Error("Stored payment amount is invalid.");
          }
          await transaction.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            SELECT "id"
            FROM "Instalment"
            WHERE "businessId" = ${payment.businessId}::uuid
              AND "agreementId" = ${payment.agreementId}::uuid
              AND "status" IN (
                'SCHEDULED'::"InstalmentStatus",
                'PARTIALLY_PAID'::"InstalmentStatus",
                'OVERDUE'::"InstalmentStatus"
              )
            ORDER BY "sequence" ASC, "id" ASC
            FOR UPDATE
          `);
          const instalments = await transaction.instalment.findMany({
            where: {
              businessId: payment.businessId,
              agreementId: payment.agreementId,
              status: { in: ["SCHEDULED", "PARTIALLY_PAID", "OVERDUE"] },
            },
            orderBy: [{ sequence: "asc" }, { id: "asc" }],
            select: {
              id: true,
              amount: true,
              allocations: { select: { amount: true } },
            },
          });
          const targets = instalments.map((instalment) => {
            const amountCents = parseKesAmount(instalment.amount.toFixed(2));
            const allocatedCents = instalment.allocations.reduce(
              (total, allocation) => {
                const cents = parseKesAmount(allocation.amount.toFixed(2));
                if (cents === null) {
                  throw new Error("Stored instalment allocation is invalid.");
                }
                return total + cents;
              },
              0n,
            );
            if (amountCents === null) {
              throw new Error("Stored instalment amount is invalid.");
            }
            return { id: instalment.id, amountCents, allocatedCents };
          });
          const allocations = allocatePaymentAcrossInstalments(
            paymentCents,
            targets,
          );
          const targetById = new Map(
            targets.map((target) => [target.id, target]),
          );
          for (const allocation of allocations) {
            const target = targetById.get(allocation.instalmentId);
            if (!target) {
              throw new Error("Payment allocation target was not found.");
            }
            const paidCents = target.allocatedCents + allocation.amountCents;
            const isFullyPaid = paidCents === target.amountCents;
            await transaction.paymentAllocation.create({
              data: {
                businessId: payment.businessId,
                paymentId: payment.id,
                instalmentId: target.id,
                amount: new Prisma.Decimal(
                  formatKesCents(allocation.amountCents),
                ),
              },
            });
            const updatedInstalment = await transaction.instalment.updateMany({
              where: {
                id: target.id,
                businessId: payment.businessId,
                status: { in: ["SCHEDULED", "PARTIALLY_PAID", "OVERDUE"] },
              },
              data: {
                status: isFullyPaid ? "PAID" : "PARTIALLY_PAID",
                paidAt: isFullyPaid ? new Date() : null,
              },
            });
            if (updatedInstalment.count !== 1) {
              throw new Error("Instalment changed during payment allocation.");
            }
          }
          const remainingInstalments = await transaction.instalment.count({
            where: {
              businessId: payment.businessId,
              agreementId: payment.agreementId,
              status: { notIn: ["PAID", "WAIVED"] },
            },
          });
          if (remainingInstalments === 0) {
            const completedAgreement =
              await transaction.financingAgreement.updateMany({
                where: {
                  id: payment.agreementId,
                  businessId: payment.businessId,
                  status: "ACTIVE",
                },
                data: { status: "COMPLETED" },
              });
            if (completedAgreement.count === 1) {
              await transaction.auditLog.create({
                data: {
                  businessId: payment.businessId,
                  action: "AGREEMENT_COMPLETED",
                  targetType: "AGREEMENT",
                  targetId: payment.agreementId,
                },
              });
            }
          }

          // Issue an authenticated RELEASE command if the device is currently restricted
          // and no unpaid instalment remains past its agreement grace period.
          const agreementForRelease = await transaction.financingAgreement.findFirst({
            where: { id: payment.agreementId, businessId: payment.businessId },
            select: {
              deviceId: true,
              gracePeriodDays: true,
              device: {
                select: {
                  status: true,
                  credentials: {
                    where: { revokedAt: null },
                    select: { tokenHash: true },
                    take: 1,
                  },
                },
              },
            },
          });
          if (
            agreementForRelease &&
            agreementForRelease.device.status === "RESTRICTED" &&
            agreementForRelease.device.credentials.length === 1
          ) {
            const graceCutoff = new Date(
              Date.now() - agreementForRelease.gracePeriodDays * 24 * 60 * 60 * 1000,
            );
            const stillOverdue = await transaction.instalment.count({
              where: {
                businessId: payment.businessId,
                agreementId: payment.agreementId,
                status: { in: ["SCHEDULED", "PARTIALLY_PAID", "OVERDUE"] },
                dueAt: { lt: graceCutoff },
              },
            });
            if (stillOverdue === 0) {
              const commandId = randomUUID();
              const nonce = randomBytes(16).toString("hex");
              const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
              const payload = deviceCommandPayload({
                id: commandId,
                type: "RELEASE",
                nonce,
                agreementId: payment.agreementId,
                expiresAt,
              });
              const signature = signDeviceCommand(
                agreementForRelease.device.credentials[0].tokenHash,
                payload,
              );
              await transaction.deviceCommand.create({
                data: {
                  id: commandId,
                  businessId: payment.businessId,
                  deviceId: agreementForRelease.deviceId,
                  agreementId: payment.agreementId,
                  type: "RELEASE",
                  idempotencyKey: `auto-release:${payment.id}`,
                  nonce,
                  reason: "Automatic release after verified M-Pesa payment cleared overdue balance.",
                  signature,
                  expiresAt,
                },
              });
              await transaction.devicePolicy.upsert({
                where: {
                  businessId_deviceId: {
                    businessId: payment.businessId,
                    deviceId: agreementForRelease.deviceId,
                  },
                },
                create: {
                  businessId: payment.businessId,
                  deviceId: agreementForRelease.deviceId,
                  restrictionsEnabled: false,
                },
                update: { restrictionsEnabled: false },
              });
              await transaction.auditLog.create({
                data: {
                  businessId: payment.businessId,
                  action: "DEVICE_AUTO_RELEASE_AUTHORISED",
                  targetType: "DEVICE",
                  targetId: agreementForRelease.deviceId,
                },
              });
            }
          }
        }
        await transaction.auditLog.create({
          data: {
            businessId: payment.businessId,
            action: isSuccessful ? "PAYMENT_CONFIRMED" : "PAYMENT_FAILED",
            targetType: "PAYMENT",
            targetId: payment.id,
          },
        });
      }
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const duplicate = await prisma.paymentCallback.findUnique({
        where: {
          businessId_callbackKey: {
            businessId: payment.businessId,
            callbackKey,
          },
        },
        select: { payloadHash: true },
      });
      if (duplicate?.payloadHash === payloadHash) {
        return response(200);
      }
      if (duplicate) {
        return response(409, "Conflicting duplicate callback.");
      }
    }
    throw error;
  }

  return response(200);
}
