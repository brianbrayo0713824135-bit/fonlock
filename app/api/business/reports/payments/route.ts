import { NextRequest, NextResponse } from "next/server";
import { getTenantActor } from "@/lib/tenant-api";
import {
  buildPaymentReportCsv,
  MAX_PAYMENT_REPORT_ROWS,
  parseNairobiDateRange,
} from "@/lib/reports";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const access = await getTenantActor(request, "reports.export");
  if (!access.ok) {
    return errorResponse(
      access.status === 401 ? "Authentication required." : "Forbidden.",
      access.status,
    );
  }

  const fromValues = request.nextUrl.searchParams.getAll("from");
  const toValues = request.nextUrl.searchParams.getAll("to");
  if (fromValues.length !== 1 || toValues.length !== 1) {
    return errorResponse("Choose one start date and one end date.", 400);
  }
  const range = parseNairobiDateRange(fromValues[0], toValues[0]);
  if (!range) {
    return errorResponse(
      "Dates must form a valid range of no more than 366 days.",
      400,
    );
  }

  const records = await prisma.payment.findMany({
    where: {
      businessId: access.actor.businessId,
      createdAt: { gte: range.start, lt: range.endExclusive },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: MAX_PAYMENT_REPORT_ROWS + 1,
    select: {
      id: true,
      amount: true,
      currency: true,
      status: true,
      providerReference: true,
      createdAt: true,
      agreement: {
        select: {
          agreementNumber: true,
          customer: { select: { fullName: true } },
        },
      },
    },
  });
  if (records.length > MAX_PAYMENT_REPORT_ROWS) {
    return errorResponse(
      "This date range contains too many payments. Narrow the range and try again.",
      422,
    );
  }

  await prisma.auditLog.create({
    data: {
      businessId: access.actor.businessId,
      actorId: access.actor.userId,
      action: "PAYMENT_REPORT_EXPORTED",
      targetType: "PAYMENT_REPORT",
      targetId: `${fromValues[0]}..${toValues[0]}`,
    },
  });

  const csv = buildPaymentReportCsv(
    records.map((payment) => ({
      paymentId: payment.id,
      createdAt: payment.createdAt,
      customerName: payment.agreement.customer.fullName,
      agreementNumber: payment.agreement.agreementNumber,
      status: payment.status,
      amount: payment.amount.toFixed(2),
      currency: payment.currency,
      providerReference: payment.providerReference,
    })),
  );
  return new NextResponse(csv, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="fonlock-payments-${fromValues[0]}-${toValues[0]}.csv"`,
      "Content-Type": "text/csv; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
