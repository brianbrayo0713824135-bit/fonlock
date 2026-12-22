import { createHash, randomBytes } from "node:crypto";

export const AGREEMENT_CONSENT_VERSION = "fonlock-financing-v1";
export const AGREEMENT_CONSENT_TEXT =
  "I have reviewed the financing price, deposit, amount financed, and instalment schedule shown here. I voluntarily agree to these financing terms. Accepting this agreement does not authorize FonLock to lock my phone or restrict access to emergency services.";
export const AGREEMENT_INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function createAgreementInvitationToken(): {
  token: string;
  tokenHash: string;
} {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashAgreementInvitationToken(token) };
}

export function hashAgreementInvitationToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isAgreementInvitationToken(value: string): boolean {
  return TOKEN_PATTERN.test(value);
}
