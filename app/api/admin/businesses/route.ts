import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
const PAGE_SIZE = 50;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const context = await getAuthContext(request);
  if (!context) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (context.role !== "SUPER_ADMIN" || context.businessId !== null) {
    return NextResponse.json(
      { error: "Forbidden." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const cursor = request.nextUrl.searchParams.get("cursor");
  if (cursor !== null && !UUID_PATTERN.test(cursor)) {
    return NextResponse.json(
      { error: "Cursor is invalid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const businesses = await prisma.business.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: {
      id: true,
      name: true,
      phone: true,
      registrationNumber: true,
      status: true,
      createdAt: true,
      _count: {
        select: {
          customers: true,
          devices: true,
          agreements: true,
          payments: true,
        },
      },
    },
  });
  const hasMore = businesses.length > PAGE_SIZE;
  const page = businesses.slice(0, PAGE_SIZE);

  return NextResponse.json(
    {
      businesses: page,
      nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
