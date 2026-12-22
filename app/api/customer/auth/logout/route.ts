import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/auth";
import { clearCustomerSession } from "@/lib/customer-auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }
  const response = NextResponse.json({ ok: true });
  await clearCustomerSession(request, response);
  return response;
}
