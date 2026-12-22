import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const context = await getAuthContext(request);
  if (!context) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      userId: context.userId,
      role: context.role,
      businessId: context.businessId,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
