import { NextRequest, NextResponse } from "next/server";
import { getTenantActor } from "@/lib/tenant-api";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
const PAGE_SIZE = 50;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const access = await getTenantActor(request, "payments.read");
  if (!access.ok) {
    return errorResponse(
      access.status === 401 ? "Authentication required." : "Forbidden.",
      access.status,
    );
  }

  const cursor = request.nextUrl.searchParams.get("cursor");
  if (cursor !== null && !UUID_PATTERN.test(cursor)) {
    return errorResponse("Cursor is invalid.", 400);
  }

  const records = await prisma.payment.findMany({
    where: { businessId: access.actor.businessId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: {
      id: true,
      amount: true,
      currency: true,
      status: true,
      providerReference: true,
      payerPhone: true,
      createdAt: true,
      confirmedAt: true,
      agreement: {
        select: {
          agreementNumber: true,
          customer: { select: { fullName: true } },
        },
      },
    },
  });
  const hasMore = records.length > PAGE_SIZE;
  const payments = records.slice(0, PAGE_SIZE).map((payment) => ({
    ...payment,
    amount: payment.amount.toFixed(2),
  }));

  return NextResponse.json(
    {
      payments,
      nextCursor: hasMore ? payments[payments.length - 1]?.id ?? null : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
