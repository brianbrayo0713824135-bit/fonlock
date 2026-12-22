import { NextRequest, NextResponse } from "next/server";
import {
  clearAuthCookies,
  hasTrustedOrigin,
  revokeRefreshSession,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!hasTrustedOrigin(request)) {
    return NextResponse.json(
      { error: "Request origin is not allowed." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  await revokeRefreshSession(request);
  const response = new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
  clearAuthCookies(response);
  return response;
}
