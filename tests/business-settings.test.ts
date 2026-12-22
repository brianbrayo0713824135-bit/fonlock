import assert from "node:assert/strict";
import test from "node:test";
import { parseBusinessSettingsInput } from "../lib/business-settings";

test("business settings trim and normalize optional registration numbers", () => {
  assert.deepEqual(
    parseBusinessSettingsInput({
      name: "  FonLock Retail ",
      phone: " +254712345678 ",
      registrationNumber: "  BN-123 ",
    }),
    {
      name: "FonLock Retail",
      phone: "+254712345678",
      registrationNumber: "BN-123",
    },
  );
  assert.deepEqual(
    parseBusinessSettingsInput({
      name: "FonLock Retail",
      phone: "+254712345678",
      registrationNumber: "",
    }),
    {
      name: "FonLock Retail",
      phone: "+254712345678",
      registrationNumber: null,
    },
  );
});

test("business settings reject invalid names, phones, and oversized identifiers", () => {
  assert.equal(
    parseBusinessSettingsInput({
      name: "X",
      phone: "+254712345678",
    }),
    null,
  );
  assert.equal(
    parseBusinessSettingsInput({
      name: "FonLock Retail",
      phone: "+254212345678",
    }),
    null,
  );
  assert.equal(
    parseBusinessSettingsInput({
      name: "FonLock Retail",
      phone: "+254712345678",
      registrationNumber: "x".repeat(65),
    }),
    null,
  );
});
