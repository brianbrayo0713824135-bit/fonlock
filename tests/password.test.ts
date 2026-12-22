import assert from "node:assert/strict";
import test from "node:test";
import { hashPassword, verifyPassword } from "../lib/password";

test("password hashes are salted and verify only the matching password", async () => {
  const password = "fonlock-test-password";
  const firstHash = await hashPassword(password);
  const secondHash = await hashPassword(password);

  assert.notEqual(firstHash, secondHash);
  assert.equal(await verifyPassword(password, firstHash), true);
  assert.equal(await verifyPassword("another-password", firstHash), false);
});

test("password verification rejects malformed hashes", async () => {
  assert.equal(await verifyPassword("password", "not-a-password-hash"), false);
});

test("password hashing rejects weak or oversized passwords", async () => {
  await assert.rejects(hashPassword("too-short"), RangeError);
  await assert.rejects(hashPassword("x".repeat(129)), RangeError);
});
