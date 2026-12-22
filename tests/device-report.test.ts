import assert from "node:assert/strict";
import test from "node:test";
import { parseDeviceReport } from "../lib/device-report";

test("device report accepts bounded self-reported compatibility and security fields", () => {
  const parsed = parseDeviceReport({
    manufacturer: " Example ",
    model: "Device 1",
    androidVersion: "15",
    androidApiLevel: 35,
    appVersion: "0.2.0",
    deviceOwnerReported: false,
    secureLockScreenReported: true,
    storageEncryptionStatusReported: "ACTIVE",
    networkConnectedReported: true,
    appCapabilities: [
      "REPORTING_ONLY",
      "CUSTOMER_ACCOUNT",
      "MPESA_STK_REQUEST",
      "DEVICE_OWNER_COMMAND_ACK",
    ],
  });

  assert.equal(parsed.valid, true);
  if (parsed.valid) {
    assert.equal(parsed.report.manufacturer, "Example");
    assert.deepEqual(parsed.report.appCapabilities, [
      "REPORTING_ONLY",
      "CUSTOMER_ACCOUNT",
      "MPESA_STK_REQUEST",
      "DEVICE_OWNER_COMMAND_ACK",
    ]);
  }
});

test("device report rejects invalid status, booleans, and app capabilities", () => {
  assert.equal(
    parseDeviceReport({ storageEncryptionStatusReported: "ENCRYPTED" }).valid,
    false,
  );
  assert.equal(parseDeviceReport({ deviceOwnerReported: "yes" }).valid, false);
  assert.equal(
    parseDeviceReport({ appCapabilities: ["REMOTE_LOCK"] }).valid,
    false,
  );
  assert.equal(parseDeviceReport({ androidApiLevel: 999 }).valid, false);
});
