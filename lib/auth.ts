import "server-only";
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DUMMY_PASSWORD_HASH, verifyPassword } from "@/lib/password";

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MINUTES = 15;
const LOGIN_ATTEMPT_LIMIT = 10;

type AuthIdentity = {
  userId: string;
  role: UserRole;
  businessId: string | null;
  sessionId: string;
};

export type AuthContext = AuthIdentity & {
  permissions: string[];
};

type AccessClaims = AuthIdentity & {
  iat: number;
  exp: number;
  iss: "fonlock";
  aud: "fonlock-web";
};

type SessionUser = {
  id: string;
  email: string;
  role: UserRole;
  businessId: string | null;
  isActive: boolean;
  permissions: string[];
  business: { status: "PENDING" | "ACTIVE" | "SUSPENDED" } | null;
};

function secret(name: "SESSION_SECRET" | "RATE_LIMIT_SECRET"): string {
  const value = process.env[name];
  if (!value || Buffer.byteLength(value, "utf8") < 32) {
    throw new Error(`${name} must be configured with at least 32 bytes.`);
  }
  return value;
}

function cookieNames() {
  const prefix = process.env.NODE_ENV === "production" ? "__Host-" : "";
  return {
    access: `${prefix}fonlock-access`,
    refresh: `${prefix}fonlock-refresh`,
  };
}

export function accessCookieName(): string {
  return cookieNames().access;
}

function createAccessToken(context: AuthIdentity): string {
  const now = Math.floor(Date.now() / 1000);
  const claims: AccessClaims = {
    userId: context.userId,
    role: context.role,
    businessId: context.businessId,
    sessionId: context.sessionId,
    iat: now,
    exp: now + ACCESS_TOKEN_TTL_SECONDS,
    iss: "fonlock",
    aud: "fonlock-web",
  };
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  ).toString("base64url");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const unsignedToken = `${header}.${payload}`;
  const signature = createHmac("sha256", secret("SESSION_SECRET"))
    .update(unsignedToken)
    .digest("base64url");

  return `${unsignedToken}.${signature}`;
}

function parseClaims(value: unknown): AccessClaims | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const claims = value as Partial<AccessClaims>;
  const validRoles: UserRole[] = [
    "SUPER_ADMIN",
    "BUSINESS_ADMIN",
    "BUSINESS_STAFF",
  ];

  if (
    typeof claims.userId !== "string" ||
    typeof claims.sessionId !== "string" ||
    (typeof claims.businessId !== "string" &&
      claims.businessId !== null) ||
    !validRoles.includes(claims.role as UserRole) ||
    typeof claims.iat !== "number" ||
    typeof claims.exp !== "number" ||
    claims.iss !== "fonlock" ||
    claims.aud !== "fonlock-web"
  ) {
    return null;
  }

  return claims as AccessClaims;
}

export function verifyAccessToken(token: string): AccessClaims | null {
  if (token.length > 4096) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    return null;
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  let header: unknown;
  let payload: unknown;

  try {
    header = JSON.parse(
      Buffer.from(encodedHeader, "base64url").toString("utf8"),
    );
    payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    );
  } catch {
    return null;
  }

  if (
    typeof header !== "object" ||
    header === null ||
    !("alg" in header) ||
    header.alg !== "HS256" ||
    !("typ" in header) ||
    header.typ !== "JWT"
  ) {
    return null;
  }

  const expectedSignature = createHmac("sha256", secret("SESSION_SECRET"))
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();
  const actualSignature = Buffer.from(encodedSignature, "base64url");
  if (
    actualSignature.length !== expectedSignature.length ||
    !timingSafeEqual(actualSignature, expectedSignature)
  ) {
    return null;
  }

  const claims = parseClaims(payload);
  const now = Math.floor(Date.now() / 1000);
  if (!claims || claims.exp <= now || claims.iat > now + 60) {
    return null;
  }

  return claims;
}

function setAuthCookies(
  response: NextResponse,
  context: AuthIdentity,
  refreshToken: string,
  refreshExpiresAt: Date,
): void {
  const names = cookieNames();
  const secure = process.env.NODE_ENV === "production";

  response.cookies.set(names.access, createAccessToken(context), {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: ACCESS_TOKEN_TTL_SECONDS,
  });
  response.cookies.set(names.refresh, refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    expires: refreshExpiresAt,
  });
}

export function clearAuthCookies(response: NextResponse): void {
  const names = cookieNames();
  const secure = process.env.NODE_ENV === "production";
  for (const name of [names.access, names.refresh]) {
    response.cookies.set(name, "", {
      httpOnly: true,
      secure,
      sameSite: "strict",
      path: "/",
      expires: new Date(0),
      maxAge: 0,
    });
  }
}

function isEligibleUser(user: SessionUser): boolean {
  if (!user.isActive) {
    return false;
  }

  if (user.role === "SUPER_ADMIN") {
    return user.businessId === null;
  }

  return user.businessId !== null && user.business?.status === "ACTIVE";
}

async function createUserSession(
  response: NextResponse,
  user: SessionUser,
): Promise<void> {
  secret("SESSION_SECRET");
  const refreshToken = randomBytes(32).toString("base64url");
  const refreshExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
  const session = await prisma.$transaction(async (transaction) => {
    const createdSession = await transaction.session.create({
      data: {
        userId: user.id,
        refreshTokenHash: createHash("sha256")
          .update(refreshToken)
          .digest("hex"),
        expiresAt: refreshExpiresAt,
      },
    });
    await transaction.auditLog.create({
      data: {
        businessId: user.businessId,
        actorId: user.id,
        action: "AUTH_LOGIN",
        targetType: "SESSION",
        targetId: createdSession.id,
      },
    });
    return createdSession;
  });

  setAuthCookies(
    response,
    {
      userId: user.id,
      role: user.role,
      businessId: user.businessId,
      sessionId: session.id,
    },
    refreshToken,
    refreshExpiresAt,
  );
}

function rateLimitHash(email: string, clientIp: string): string {
  return createHmac("sha256", secret("RATE_LIMIT_SECRET"))
    .update(`${email}\0${clientIp}`)
    .digest("hex");
}

export async function consumeLoginAttempt(
  email: string,
  request: NextRequest,
): Promise<boolean> {
  secret("RATE_LIMIT_SECRET");
  const forwardedIp = request.headers.get("x-vercel-forwarded-for");
  const clientIp =
    forwardedIp?.split(",")[0].trim().slice(0, 64) ??
    (process.env.NODE_ENV === "production" ? "" : "127.0.0.1");
  if (!clientIp) {
    throw new Error("Trusted client IP is missing from the Vercel request.");
  }
  const keyHash = rateLimitHash(email, clientIp);

  const rows = await prisma.$queryRaw<Array<{ blocked: boolean }>>`
    INSERT INTO "LoginRateLimit"
      ("keyHash", "windowStartedAt", "attempts", "blockedUntil", "updatedAt")
    VALUES (${keyHash}, CURRENT_TIMESTAMP, 1, NULL, CURRENT_TIMESTAMP)
    ON CONFLICT ("keyHash") DO UPDATE SET
      "attempts" = CASE
        WHEN "LoginRateLimit"."blockedUntil" > CURRENT_TIMESTAMP
          THEN "LoginRateLimit"."attempts"
        WHEN "LoginRateLimit"."windowStartedAt" <=
          CURRENT_TIMESTAMP - (${LOGIN_WINDOW_MINUTES} * INTERVAL '1 minute')
          THEN 1
        ELSE "LoginRateLimit"."attempts" + 1
      END,
      "windowStartedAt" = CASE
        WHEN "LoginRateLimit"."blockedUntil" > CURRENT_TIMESTAMP
          THEN "LoginRateLimit"."windowStartedAt"
        WHEN "LoginRateLimit"."windowStartedAt" <=
          CURRENT_TIMESTAMP - (${LOGIN_WINDOW_MINUTES} * INTERVAL '1 minute')
          THEN CURRENT_TIMESTAMP
        ELSE "LoginRateLimit"."windowStartedAt"
      END,
      "blockedUntil" = CASE
        WHEN "LoginRateLimit"."blockedUntil" > CURRENT_TIMESTAMP
          THEN "LoginRateLimit"."blockedUntil"
        WHEN "LoginRateLimit"."windowStartedAt" <=
          CURRENT_TIMESTAMP - (${LOGIN_WINDOW_MINUTES} * INTERVAL '1 minute')
          THEN NULL
        WHEN "LoginRateLimit"."attempts" + 1 >= ${LOGIN_ATTEMPT_LIMIT}
          THEN CURRENT_TIMESTAMP + (${LOGIN_WINDOW_MINUTES} * INTERVAL '1 minute')
        ELSE NULL
      END,
      "updatedAt" = CURRENT_TIMESTAMP
    RETURNING (
      "blockedUntil" IS NOT NULL AND "blockedUntil" > CURRENT_TIMESTAMP
    ) AS "blocked"
  `;

  return rows[0]?.blocked ?? true;
}

export async function createLoginSession(
  response: NextResponse,
  email: string,
  password: string,
): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { business: { select: { status: true } } },
  });
  const passwordMatches = await verifyPassword(
    password,
    user?.passwordHash ?? DUMMY_PASSWORD_HASH,
  );

  if (!user || !passwordMatches || !isEligibleUser(user)) {
    return false;
  }

  await createUserSession(response, user);
  return true;
}

async function revokeSession(
  sessionId: string,
  action: "AUTH_LOGOUT" | "AUTH_REFRESH_REUSE_REVOKE",
  revokedAt: Date,
): Promise<void> {
  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      userId: true,
      user: { select: { businessId: true } },
    },
  });
  if (!session) {
    return;
  }

  await prisma.$transaction(async (transaction) => {
    const result = await transaction.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt },
    });
    if (result.count === 1) {
      await transaction.auditLog.create({
        data: {
          businessId: session.user.businessId,
          actorId: session.userId,
          action,
          targetType: "SESSION",
          targetId: session.id,
        },
      });
    }
  });
}

export async function getAuthContextFromAccessToken(
  accessToken: string | undefined,
): Promise<AuthContext | null> {
  if (!accessToken) {
    return null;
  }

  const claims = verifyAccessToken(accessToken);
  if (!claims) {
    return null;
  }

  const session = await prisma.session.findFirst({
    where: {
      id: claims.sessionId,
      userId: claims.userId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    include: {
      user: {
        include: { business: { select: { status: true } } },
      },
    },
  });

  if (
    !session ||
    !isEligibleUser(session.user) ||
    session.user.role !== claims.role ||
    session.user.businessId !== claims.businessId
  ) {
    return null;
  }

  return {
    userId: session.userId,
    role: session.user.role,
    businessId: session.user.businessId,
    sessionId: session.id,
    permissions: session.user.permissions,
  };
}

export async function getAuthContext(
  request: NextRequest,
): Promise<AuthContext | null> {
  return getAuthContextFromAccessToken(
    request.cookies.get(cookieNames().access)?.value,
  );
}

export async function rotateRefreshSession(
  request: NextRequest,
  response: NextResponse,
): Promise<boolean> {
  const refreshToken = request.cookies.get(cookieNames().refresh)?.value;
  if (!refreshToken) {
    return false;
  }

  const oldHash = createHash("sha256").update(refreshToken).digest("hex");
  const session = await prisma.session.findUnique({
    where: { refreshTokenHash: oldHash },
    include: {
      user: {
        include: { business: { select: { status: true } } },
      },
    },
  });
  const now = new Date();
  if (!session) {
    const reusedTokenSession = await prisma.session.findUnique({
      where: { previousRefreshTokenHash: oldHash },
      select: { id: true },
    });
    if (reusedTokenSession) {
      await revokeSession(
        reusedTokenSession.id,
        "AUTH_REFRESH_REUSE_REVOKE",
        now,
      );
    }
    return false;
  }

  if (
    session.revokedAt !== null ||
    session.expiresAt <= now ||
    !isEligibleUser(session.user)
  ) {
    return false;
  }

  const newRefreshToken = randomBytes(32).toString("base64url");
  const newRefreshExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);
  const updated = await prisma.session.updateMany({
    where: {
      id: session.id,
      refreshTokenHash: oldHash,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    data: {
      previousRefreshTokenHash: oldHash,
      refreshTokenHash: createHash("sha256")
        .update(newRefreshToken)
        .digest("hex"),
      expiresAt: newRefreshExpiresAt,
      lastUsedAt: now,
    },
  });

  if (updated.count !== 1) {
    const reusedTokenSession = await prisma.session.findUnique({
      where: { previousRefreshTokenHash: oldHash },
      select: { id: true },
    });
    if (reusedTokenSession) {
      await revokeSession(
        reusedTokenSession.id,
        "AUTH_REFRESH_REUSE_REVOKE",
        new Date(),
      );
    }
    return false;
  }

  setAuthCookies(
    response,
    {
      userId: session.user.id,
      role: session.user.role,
      businessId: session.user.businessId,
      sessionId: session.id,
    },
    newRefreshToken,
    newRefreshExpiresAt,
  );
  return true;
}

export async function revokeRefreshSession(request: NextRequest): Promise<void> {
  const refreshToken = request.cookies.get(cookieNames().refresh)?.value;
  if (!refreshToken) {
    return;
  }

  const refreshTokenHash = createHash("sha256")
    .update(refreshToken)
    .digest("hex");
  const session = await prisma.session.findFirst({
    where: {
      OR: [
        { refreshTokenHash },
        { previousRefreshTokenHash: refreshTokenHash },
      ],
      revokedAt: null,
    },
  });
  if (session) {
    await revokeSession(session.id, "AUTH_LOGOUT", new Date());
  }
}

export function hasTrustedOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && URL.canParse(origin) &&
    new URL(origin).origin === request.nextUrl.origin;
}
