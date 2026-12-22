import assert from "node:assert/strict";
import test from "node:test";
import {
  signDeviceCommand,
  verifyDeviceCommand,
  deviceCommandPayload,
} from "../lib/device-management";

test("device command signatures verify and reject tampering", () => {
  const command = {
    id: "11111111-1111-4111-8111-111111111111",
    type: "RESTRICT",
    nonce: "nonce",
    agreementId: "22222222-2222-4222-8222-222222222222",
    expiresAt: new Date("2026-12-22T12:00:00.000Z"),
  };
  const payload = deviceCommandPayload(command);
  const signature = signDeviceCommand("credential-token-hash", payload);

  assert.equal(verifyDeviceCommand("credential-token-hash", payload, signature), true);
  assert.equal(
    verifyDeviceCommand("credential-token-hash", `${payload}.tampered`, signature),
    false,
  );
});
