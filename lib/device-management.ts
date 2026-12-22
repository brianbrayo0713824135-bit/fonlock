import { createHmac, timingSafeEqual } from "node:crypto";

export function deviceCommandPayload(command: {
  id: string;
  type: string;
  nonce: string;
  agreementId: string | null;
  expiresAt: Date;
}) {
  return [
    command.id,
    command.type,
    command.nonce,
    command.agreementId ?? "",
    command.expiresAt.toISOString(),
  ].join(".");
}

export function signDeviceCommand(
  credentialTokenHash: string,
  payload: string,
): string {
  return createHmac("sha256", credentialTokenHash)
    .update(payload)
    .digest("base64url");
}

export function verifyDeviceCommand(
  credentialTokenHash: string,
  payload: string,
  signature: string,
): boolean {
  const expected = Buffer.from(signDeviceCommand(credentialTokenHash, payload));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
