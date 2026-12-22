import assert from "node:assert/strict";
import test from "node:test";
import { requireBusinessScope, TenantAccessError } from "../lib/authorization";

test("business staff are scoped to their own business", () => {
  assert.equal(
    requireBusinessScope(
      { role: "BUSINESS_STAFF", businessId: "tenant-a" },
      "tenant-a",
    ),
    "tenant-a",
  );
});

test("business staff cannot access another tenant", () => {
  assert.throws(
    () =>
      requireBusinessScope(
        { role: "BUSINESS_ADMIN", businessId: "tenant-a" },
        "tenant-b",
      ),
    TenantAccessError,
  );
});

test("super-admins need a separate explicit access path", () => {
  assert.throws(
    () =>
      requireBusinessScope(
        { role: "SUPER_ADMIN", businessId: null },
        "tenant-a",
      ),
    TenantAccessError,
  );
});
