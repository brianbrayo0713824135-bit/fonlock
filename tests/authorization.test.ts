import assert from "node:assert/strict";
import test from "node:test";
import { requireBusinessScope, TenantAccessError } from "../lib/authorization";
import { parseCustomerInput } from "../lib/customer";
import {
  hasBusinessPermission,
  parseBusinessPermissions,
} from "../lib/permissions";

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

test("business administrators retain access while staff need explicit permissions", () => {
  assert.equal(
    hasBusinessPermission("BUSINESS_ADMIN", [], "customers.write"),
    true,
  );
  assert.equal(
    hasBusinessPermission("BUSINESS_STAFF", [], "customers.write"),
    false,
  );
  assert.equal(
    hasBusinessPermission(
      "BUSINESS_STAFF",
      ["customers.read", "customers.write"],
      "customers.write",
    ),
    true,
  );
});

test("staff permissions reject unknown grants and remove duplicates", () => {
  assert.deepEqual(
    parseBusinessPermissions(["customers.read", "customers.read"]),
    ["customers.read"],
  );
  assert.equal(parseBusinessPermissions(["platform.admin"]), null);
  assert.equal(parseBusinessPermissions("customers.read"), null);
});

test("customer edits normalize optional contact fields", () => {
  assert.deepEqual(
    parseCustomerInput({
      fullName: "  Amina Otieno ",
      phone: " +254712345678 ",
      email: " AMINA@example.test ",
    }),
    {
      fullName: "Amina Otieno",
      phone: "+254712345678",
      email: "amina@example.test",
    },
  );
});

test("customer edits reject invalid contact details", () => {
  assert.equal(
    parseCustomerInput({
      fullName: "A",
      phone: "+254712345678",
      email: "",
    }),
    null,
  );
  assert.equal(
    parseCustomerInput({
      fullName: "Amina Otieno",
      phone: "+254212345678",
    }),
    null,
  );
});
