import "server-only";

import { createHash, randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const CUSTOMER_SESSION_COOKIE = "fonlock_customer_session";
const CUSTOMER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

export function customerSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
  };
}

export async function createCustomerSession(
  response: NextResponse,
  customer: { id: string; businessId: string },
) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + CUSTOMER_SESSION_TTL_MS);
  await prisma.customerSession.create({
    data: {
      businessId: customer.businessId,
      customerId: customer.id,
      tokenHash: tokenHash(token),
      expiresAt,
    },
  });
  response.cookies.set(CUSTOMER_SESSION_COOKIE, token, {
    ...customerSessionCookieOptions(),
    expires: expiresAt,
  });
  return token;
}

export async function getCustomerSession(request: NextRequest) {
  const token = request.cookies.get(CUSTOMER_SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.customerSession.findUnique({
    where: { tokenHash: tokenHash(token) },
    select: {
      id: true,
      customerId: true,
      businessId: true,
      expiresAt: true,
      customer: {
        select: { id: true, businessId: true, fullName: true, email: true, phone: true },
      },
    },
  });
  if (!session || session.expiresAt <= new Date()) return null;
  await prisma.customerSession.update({
    where: { id: session.id },
    data: { lastUsedAt: new Date() },
  });
  return session;
}

export async function clearCustomerSession(request: NextRequest, response: NextResponse) {
  const token = request.cookies.get(CUSTOMER_SESSION_COOKIE)?.value;
  if (token) {
    await prisma.customerSession.deleteMany({
      where: { tokenHash: tokenHash(token) },
    });
  }
  response.cookies.set(CUSTOMER_SESSION_COOKIE, "", {
    ...customerSessionCookieOptions(),
    expires: new Date(0),
  });
}
