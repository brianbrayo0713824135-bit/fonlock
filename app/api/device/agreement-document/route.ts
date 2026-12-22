import { NextRequest, NextResponse } from "next/server";
import { authenticateDeviceRequest } from "@/lib/device-api";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const authentication = await authenticateDeviceRequest(request);
  if (!authentication.ok) {
    return NextResponse.json(
      { error: authentication.error },
      { status: authentication.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const agreement = await prisma.financingAgreement.findFirst({
    where: {
      businessId: authentication.businessId,
      deviceId: authentication.deviceId,
      status: { in: ["ACTIVE", "COMPLETED"] },
      customerAcceptedAt: { not: null },
    },
    orderBy: [{ createdAt: "desc" }],
    select: {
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
      business: { select: { name: true, phone: true, registrationNumber: true } },
      customer: { select: { fullName: true, phone: true, reference: true } },
      device: { select: { manufacturer: true, model: true, serialNumber: true } },
    },
  });

  if (!agreement) {
    return NextResponse.json(
      { error: "No accepted financing agreement was found." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const lines = [
    "FONLOCK DEVICE FINANCING AGREEMENT SUMMARY",
    "==========================================",
    `Agreement Number : ${agreement.agreementNumber}`,
    `Status           : ${agreement.status}`,
    "",
    "FINANCING BUSINESS",
    `Name             : ${agreement.business.name}`,
    `Support Phone    : ${agreement.business.phone ?? "Not listed"}`,
    `Reg. Number      : ${agreement.business.registrationNumber ?? "Not listed"}`,
    "",
    "CUSTOMER",
    `Full Name        : ${agreement.customer.fullName}`,
    `Phone            : ${agreement.customer.phone}`,
    `Reference        : ${agreement.customer.reference}`,
    "",
    "FINANCED DEVICE",
    `Model            : ${agreement.device.manufacturer} ${agreement.device.model}`,
    `Serial Number    : ${agreement.device.serialNumber ?? "Not recorded"}`,
    "",
    "FINANCIAL TERMS",
    `Original Price   : KES ${agreement.originalPrice.toFixed(2)}`,
    `Initial Deposit  : KES ${agreement.deposit.toFixed(2)}`,
    `Financed Amount  : KES ${agreement.financedAmount.toFixed(2)}`,
    `Instalment       : KES ${agreement.instalmentAmount.toFixed(2)} (${agreement.frequency})`,
    `Grace Period     : ${agreement.gracePeriodDays} day(s)`,
    `Start Date       : ${agreement.startsAt.toISOString().slice(0, 10)}`,
    `End Date         : ${agreement.endsAt ? agreement.endsAt.toISOString().slice(0, 10) : "N/A"}`,
    "",
    "CUSTOMER CONSENT",
    `Accepted At      : ${agreement.customerAcceptedAt?.toISOString() ?? "N/A"}`,
    `Consent Version  : ${agreement.customerConsentVersion ?? "N/A"}`,
    "",
    "Note: Emergency calling remains available at all times under Android.",
  ];

  return new NextResponse(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="fonlock-agreement-${agreement.agreementNumber}.txt"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
