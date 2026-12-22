import { NextRequest, NextResponse } from "next/server";
import {
  consumeLoginAttempt,
  createLoginSession,
  hasTrustedOrigin,
} from "@/lib/auth";

export const runtime = "nodejs";
const MAX_BODY_BYTES = 4096;

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

async function readJsonBody(
  request: NextRequest,
): Promise<
  | { kind: "ok"; value: unknown }
  | { kind: "invalid" }
  | { kind: "too-large" }
> {
  const reader = request.body?.getReader();
  if (!reader) {
    return { kind: "invalid" };
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    totalBytes += value.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      await reader.cancel();
      return { kind: "too-large" };
    }
    chunks.push(value);
  }

  try {
    return {
      kind: "ok",
      value: JSON.parse(Buffer.concat(chunks, totalBytes).toString("utf8")),
    };
  } catch {
    return { kind: "invalid" };
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!hasTrustedOrigin(request)) {
    return errorResponse("Request origin is not allowed.", 403);
  }
  if (
    request.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase() !== "application/json"
  ) {
    return errorResponse("Expected an application/json request.", 415);
  }

  const result = await readJsonBody(request);
  if (result.kind === "too-large") {
    return errorResponse("Request body is too large.", 413);
  }
  if (result.kind === "invalid") {
    return errorResponse("Request body must be valid JSON.", 400);
  }
  const body = result.value;

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return errorResponse("Request body must be an object.", 400);
  }

  const credentials = body as { email?: unknown; password?: unknown };
  if (
    typeof credentials.email !== "string" ||
    typeof credentials.password !== "string"
  ) {
    return errorResponse("Email and password are required.", 400);
  }

  const email = credentials.email.trim().toLowerCase();
  const password = credentials.password;
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    password.length < 1 ||
    password.length > 128
  ) {
    return errorResponse("Email or password is invalid.", 400);
  }

  if (await consumeLoginAttempt(email, request)) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Try again later." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": "900",
        },
      },
    );
  }

  const response = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
  if (!(await createLoginSession(response, email, password))) {
    return errorResponse("Email or password is invalid.", 401);
  }

  return response;
}
