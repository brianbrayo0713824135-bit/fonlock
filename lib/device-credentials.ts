import { createHash, randomBytes } from "node:crypto";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const DEVICE_CONSENT_VERSION = "fonlock-device-reporting-v2";
export const DEVICE_CONSENT_TEXT =
  "I consent to reporting my device model, Android and app versions, device-owner status, screen-lock and storage-encryption state, network connectivity, and FonLock app features to the financing business. These are self-reported diagnostics and are not independently verified. FonLock will not collect my location, contacts, app usage, IMEI, or serial number, and this registration does not authorize device restrictions.";

export function createDeviceCredential(): {
  token: string;
  tokenHash: string;
} {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashDeviceCredential(token) };
}

export function hashDeviceCredential(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isDeviceCredential(value: string): boolean {
  return TOKEN_PATTERN.test(value);
}
