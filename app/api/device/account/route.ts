import { NextRequest, NextResponse } from "next/server";
import { authenticateDeviceRequest } from "@/lib/device-api";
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

export async function GET(request: NextRequest): Promise<NextResponse> {
  const authentication = await authenticateDeviceRequest(request);
  if (!authentication.ok) {
    return errorResponse(authentication.error, authentication.status);
  }

  const credentialUse = await prisma.deviceCredential.updateMany({
    where: {
      id: authentication.credentialId,
      businessId: authentication.businessId,
      deviceId: authentication.deviceId,
      revokedAt: null,
    },
    data: { lastUsedAt: new Date() },
  });
  if (credentialUse.count !== 1) {
    return errorResponse("Device credential is invalid or revoked.", 401);
  }

  const activeAgreements = await prisma.financingAgreement.findMany({
    where: {
      businessId: authentication.businessId,
      deviceId: authentication.deviceId,
      status: { in: ["ACTIVE", "COMPLETED"] },
      customerAcceptedAt: { not: null },
    },
    select: { id: true },
    take: 2,
  });
  if (activeAgreements.length === 0) {
    return errorResponse("No accepted financing agreement was found.", 404);
  }
  if (activeAgreements.length > 1) {
    return errorResponse(
      "More than one accepted agreement is assigned to this device. Contact the business.",
      409,
    );
  }

  const agreement = await prisma.financingAgreement.findFirst({
    where: {
      id: activeAgreements[0].id,
      businessId: authentication.businessId,
      deviceId: authentication.deviceId,
      status: { in: ["ACTIVE", "COMPLETED"] },
      customerAcceptedAt: { not: null },
    },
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
      customer: {
        select: {
          fullName: true,
          phone: true,
          reference: true,
        },
      },
      business: { select: { name: true, phone: true } },
      device: {
        select: {
          manufacturer: true,
          model: true,
          serialNumber: true,
          imei: true,
          androidVersion: true,
          status: true,
          lastConnectedAt: true,
          deviceReports: {
            orderBy: { checkedAt: "desc" },
            take: 1,
            select: {
              manufacturer: true,
              model: true,
              androidVersion: true,
              androidApiLevel: true,
              appVersion: true,
              deviceOwnerReported: true,
              secureLockScreenReported: true,
              storageEncryptionStatusReported: true,
              networkConnectedReported: true,
              appCapabilities: true,
              checkedAt: true,
            },
          },
        },
      },
      instalments: {
        orderBy: { sequence: "asc" },
        select: {
          id: true,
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
          provider: true,
          status: true,
          providerReference: true,
          createdAt: true,
          confirmedAt: true,
        },
      },
    },
  });
  if (!agreement || agreement.customerAcceptedAt === null) {
    return errorResponse("No accepted financing agreement was found.", 404);
  }

  const financedCents = parseKesAmount(agreement.financedAmount.toFixed(2));
  if (financedCents === null) {
    throw new Error("Stored financed amount is invalid.");
  }
  const schedule = agreement.instalments.map((instalment) => {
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
      id: instalment.id,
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
    schedule.map((instalment) => ({
      sequence: instalment.sequence,
      amountCents: instalment.amountCents,
      paidCents: instalment.paidCents,
      dueAt: instalment.dueAt,
      waived: instalment.waived,
    })),
  );
  const nextInstalment = summary.nextInstalment
    ? schedule.find(
        (instalment) =>
          instalment.sequence === summary.nextInstalment?.sequence,
      ) ?? null
    : null;

  const overdueInstalments = schedule.filter((item) => item.status === "OVERDUE");
  const overdueCents = overdueInstalments.reduce(
    (sum, item) => sum + (item.amountCents - item.paidCents),
    0n,
  );
  const lastConfirmedPayment =
    agreement.payments.find((p) => p.status === "CONFIRMED") ?? null;
  const hasPendingPayment = agreement.payments.some((p) => p.status === "PENDING");
  const maskedImei = agreement.device.imei
    ? `${"*".repeat(Math.max(0, agreement.device.imei.length - 4))}${agreement.device.imei.slice(-4)}`
    : null;

  return NextResponse.json(
    {
      customer: agreement.customer,
      business: agreement.business,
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
        gracePeriodDays: agreement.gracePeriodDays,
        status: agreement.status,
      },
      balance: {
        paid: formatKesCents(summary.paidCents),
        outstanding: formatKesCents(summary.outstandingCents),
        waived: formatKesCents(summary.waivedCents),
        overdue: formatKesCents(overdueCents),
        overdueCount: overdueInstalments.length,
        hasPendingPayment,
        progressPercent: summary.progressPercent,
      },
      lastPayment: lastConfirmedPayment
        ? {
            amount: lastConfirmedPayment.amount.toFixed(2),
            receipt: lastConfirmedPayment.providerReference,
            confirmedAt: lastConfirmedPayment.confirmedAt?.toISOString() ?? null,
          }
        : null,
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
      instalments: schedule.map((instalment) => ({
        sequence: instalment.sequence,
        amount: formatKesCents(instalment.amountCents),
        paidAmount: formatKesCents(instalment.paidCents),
        remainingAmount: formatKesCents(
          instalment.waived
            ? 0n
            : instalment.amountCents - instalment.paidCents,
        ),
        dueAt: instalment.dueAt.toISOString(),
        status: instalment.status,
      })),
      payments: agreement.payments.map((payment) => ({
        id: payment.id,
        amount: payment.amount.toFixed(2),
        provider: payment.provider,
        status: payment.status,
        receipt: payment.providerReference,
        createdAt: payment.createdAt.toISOString(),
        confirmedAt: payment.confirmedAt?.toISOString() ?? null,
      })),
      device: {
        manufacturer: agreement.device.manufacturer,
        model: agreement.device.model,
        serialNumber: agreement.device.serialNumber,
        maskedImei,
        androidVersion: agreement.device.androidVersion,
        status: agreement.device.status,
        lastConnectedAt: agreement.device.lastConnectedAt?.toISOString() ?? null,
        latestReport: agreement.device.deviceReports[0]
          ? {
              ...agreement.device.deviceReports[0],
              checkedAt: agreement.device.deviceReports[0].checkedAt.toISOString(),
            }
          : null,
      },
      managementMode: "reporting-only",
      reportConfidence: "device-reported-not-independently-verified",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
