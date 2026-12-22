import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { consumeLoginAttempt, hasTrustedOrigin } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { readBoundedJson } from "@/lib/request-body";

export const runtime = "nodejs";

function response(
  body: Record<string, string | boolean>,
  status: number,
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!hasTrustedOrigin(request)) {
    return response({ error: "Request origin is not allowed." }, 403);
  }
  if (
    request.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase() !== "application/json"
  ) {
    return response({ error: "Expected an application/json request." }, 415);
  }

  const result = await readBoundedJson(request);
  if (result.kind === "too-large") {
    return response({ error: "Request body is too large." }, 413);
  }
  if (result.kind === "invalid") {
    return response({ error: "Request body must be valid JSON." }, 400);
  }
  if (
    typeof result.value !== "object" ||
    result.value === null ||
    Array.isArray(result.value)
  ) {
    return response({ error: "Request body must be an object." }, 400);
  }

  const input = result.value as {
    businessName?: unknown;
    businessPhone?: unknown;
    registrationNumber?: unknown;
    ownerEmail?: unknown;
    password?: unknown;
  };
  if (
    typeof input.businessName !== "string" ||
    typeof input.businessPhone !== "string" ||
    typeof input.ownerEmail !== "string" ||
    typeof input.password !== "string" ||
    (input.registrationNumber !== undefined &&
      typeof input.registrationNumber !== "string")
  ) {
    return response({ error: "Registration fields are invalid." }, 400);
  }

  const businessName = input.businessName.trim();
  const businessPhone = input.businessPhone.trim();
  const ownerEmail = input.ownerEmail.trim().toLowerCase();
  const registrationNumber =
    typeof input.registrationNumber === "string"
      ? input.registrationNumber.trim()
      : null;
  const password = input.password;

  if (
    businessName.length < 2 ||
    businessName.length > 120 ||
    !/^\+254[17]\d{8}$/.test(businessPhone) ||
    ownerEmail.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail) ||
    password.length < 12 ||
    password.length > 128 ||
    (registrationNumber !== null && registrationNumber.length > 64)
  ) {
    return response({ error: "Registration fields are invalid." }, 400);
  }

  if (await consumeLoginAttempt(ownerEmail, request)) {
    return NextResponse.json(
      { error: "Too many registration attempts. Try again later." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": "900",
        },
      },
    );
  }

  const passwordHash = await hashPassword(password);
  try {
    await prisma.$transaction(async (transaction) => {
      const business = await transaction.business.create({
        data: {
          name: businessName,
          phone: businessPhone,
          registrationNumber,
          status: "PENDING",
        },
      });
      const owner = await transaction.user.create({
        data: {
          businessId: business.id,
          email: ownerEmail,
          passwordHash,
          role: "BUSINESS_ADMIN",
        },
      });
      await transaction.auditLog.create({
        data: {
          businessId: business.id,
          actorId: owner.id,
          action: "BUSINESS_REGISTERED",
          targetType: "BUSINESS",
          targetId: business.id,
        },
      });
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return response(
        {
          accepted: true,
          message: "If the details are eligible, the request will be reviewed.",
        },
        202,
      );
    }
    throw error;
  }

  return response(
    {
      accepted: true,
      message: "Registration request received for review.",
    },
    202,
  );
}
