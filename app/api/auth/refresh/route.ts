import { NextRequest, NextResponse } from "next/server";
import {
  clearAuthCookies,
  hasTrustedOrigin,
  rotateRefreshSession,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!hasTrustedOrigin(request)) {
    return NextResponse.json(
      { error: "Request origin is not allowed." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const response = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
  if (await rotateRefreshSession(request, response)) {
    return response;
  }

  const unauthorized = NextResponse.json(
    { error: "Authentication required." },
    { status: 401, headers: { "Cache-Control": "no-store" } },
  );
  clearAuthCookies(unauthorized);
  return unauthorized;
}
