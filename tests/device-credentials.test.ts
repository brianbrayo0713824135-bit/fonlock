import assert from "node:assert/strict";
import test from "node:test";
import {
  createDeviceCredential,
  DEVICE_CONSENT_TEXT,
  DEVICE_CONSENT_VERSION,
  hashDeviceCredential,
  isDeviceCredential,
} from "../lib/device-credentials";

test("device credentials are random URL-safe tokens and are stored as hashes", () => {
  const credential = createDeviceCredential();

  assert.equal(credential.token.length, 43);
  assert.match(credential.token, /^[A-Za-z0-9_-]+$/);
  assert.notEqual(credential.token, credential.tokenHash);
  assert.equal(credential.tokenHash, hashDeviceCredential(credential.token));
  assert.equal(isDeviceCredential(credential.token), true);
  assert.equal(isDeviceCredential("invalid"), false);
});

test("device reporting consent excludes invasive identifiers and restrictions", () => {
  assert.equal(DEVICE_CONSENT_VERSION, "fonlock-device-reporting-v2");
  assert.match(DEVICE_CONSENT_TEXT, /does not authorize device restrictions/i);
  assert.match(DEVICE_CONSENT_TEXT, /self-reported diagnostics/i);
  assert.match(DEVICE_CONSENT_TEXT, /IMEI, or serial number/i);
});
