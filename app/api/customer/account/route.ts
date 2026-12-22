import { NextRequest, NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/customer-auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const session = await getCustomerSession(request);
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const agreements = await prisma.financingAgreement.findMany({
    where: {
      businessId: session.businessId,
      customerId: session.customerId,
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      agreementNumber: true,
      originalPrice: true,
      deposit: true,
      financedAmount: true,
      instalmentAmount: true,
      frequency: true,
      status: true,
      startsAt: true,
      endsAt: true,
      gracePeriodDays: true,
      instalments: {
        orderBy: { sequence: "asc" },
        select: { sequence: true, amount: true, dueAt: true, status: true, paidAt: true },
      },
      payments: {
        orderBy: { createdAt: "desc" },
        select: { id: true, amount: true, status: true, createdAt: true, confirmedAt: true },
      },
    },
  });
  return NextResponse.json(
    { customer: session.customer, agreements },
    { headers: { "Cache-Control": "no-store" } },
  );
}
