import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/auth";
import { createCustomerSession } from "@/lib/customer-auth";
import { DUMMY_PASSWORD_HASH, verifyPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { mapPrismaError } from "@/lib/prisma-errors";
import { readBoundedJson } from "@/lib/request-body";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }
  const body = await readBoundedJson(request);
  if (body.kind !== "ok") {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const input = body.value as Record<string, unknown>;
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";
  if (!email || !password) {
    return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
  }

  try {
    const customers = await prisma.customer.findMany({
      where: { email },
      take: 2,
      select: { id: true, businessId: true, passwordHash: true },
    });
    if (customers.length !== 1) {
      await verifyPassword(password, DUMMY_PASSWORD_HASH);
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }
    const customer = customers[0];
    if (!customer.passwordHash || !(await verifyPassword(password, customer.passwordHash))) {
      await verifyPassword(password, DUMMY_PASSWORD_HASH);
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const response = NextResponse.json({ ok: true });
    await createCustomerSession(response, customer);
    return response;
  } catch (error) {
    const mapped = mapPrismaError(error);
    if (mapped) {
      return NextResponse.json({ error: mapped.message }, { status: mapped.status });
    }
    throw error;
  }
}
