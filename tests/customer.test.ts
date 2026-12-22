import assert from "node:assert/strict";
import test from "node:test";
import { parseCustomerInput, parseCustomerInputWithError } from "../lib/customer";

test("customer parser normalizes Kenyan mobile formats", () => {
  assert.deepEqual(
    parseCustomerInput({
      fullName: "Jane Wanjiku",
      phone: "0712 345 678",
      email: "JANE@Example.com",
    }),
    {
      fullName: "Jane Wanjiku",
      phone: "+254712345678",
      email: "jane@example.com",
    },
  );
  assert.deepEqual(
    parseCustomerInput({
      fullName: "John Doe",
      phone: "254112345678",
    }),
    {
      fullName: "John Doe",
      phone: "+254112345678",
      email: null,
    },
  );
});

test("customer parser reports specific field errors", () => {
  const badPhone = parseCustomerInputWithError({
    fullName: "Jane Doe",
    phone: "12345",
  });
  assert.equal(badPhone.ok, false);
  if (!badPhone.ok) {
    assert.match(badPhone.error, /Kenyan mobile number/);
  }

  const badName = parseCustomerInputWithError({
    fullName: "A",
    phone: "+254712345678",
  });
  assert.equal(badName.ok, false);
  if (!badName.ok) {
    assert.match(badName.error, /Full name/);
  }
});
