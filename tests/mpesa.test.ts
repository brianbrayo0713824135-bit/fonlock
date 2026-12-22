import assert from "node:assert/strict";
import test from "node:test";
import {
  createCallbackToken,
  hashCallbackToken,
  normalizeKenyanPhone,
  parseStkCallback,
  verifyCallbackToken,
} from "../lib/mpesa";

test("callback tokens are generated and validated against stored hashes", () => {
  const token = createCallbackToken();
  const hash = hashCallbackToken(token);

  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(verifyCallbackToken(token, hash), true);
  assert.equal(verifyCallbackToken(`${token}x`, hash), false);
  assert.equal(verifyCallbackToken(token, "bad-hash"), false);
});

test("Kenyan mobile numbers are normalized to E.164", () => {
  assert.equal(normalizeKenyanPhone("0712345678"), "+254712345678");
  assert.equal(normalizeKenyanPhone("254112345678"), "+254112345678");
  assert.equal(normalizeKenyanPhone("+254712345678"), "+254712345678");
  assert.equal(normalizeKenyanPhone("+254212345678"), null);
});

test("successful callbacks require a valid receipt, amount, and payer phone", () => {
  const callback = parseStkCallback({
    Body: {
      stkCallback: {
        MerchantRequestID: "merchant-1",
        CheckoutRequestID: "checkout-1",
        ResultCode: 0,
        CallbackMetadata: {
          Item: [
            { Name: "Amount", Value: 1200 },
            { Name: "MpesaReceiptNumber", Value: "QAB12XYZ" },
            { Name: "PhoneNumber", Value: 254712345678 },
          ],
        },
      },
    },
  });

  assert.deepEqual(callback, {
    merchantRequestId: "merchant-1",
    checkoutRequestId: "checkout-1",
    resultCode: "0",
    amountKes: 1200,
    receiptNumber: "QAB12XYZ",
    phone: "+254712345678",
  });
  assert.equal(
    parseStkCallback({
      Body: {
        stkCallback: {
          MerchantRequestID: "merchant-1",
          CheckoutRequestID: "checkout-1",
          ResultCode: 0,
          CallbackMetadata: {
            Item: [
              { Name: "Amount", Value: 1200.5 },
              { Name: "MpesaReceiptNumber", Value: "QAB12XYZ" },
              { Name: "PhoneNumber", Value: 254712345678 },
            ],
          },
        },
      },
    }),
    null,
  );
});

test("failed callbacks do not require success-only metadata", () => {
  assert.deepEqual(
    parseStkCallback({
      Body: {
        stkCallback: {
          MerchantRequestID: "merchant-1",
          CheckoutRequestID: "checkout-1",
          ResultCode: 1032,
        },
      },
    }),
    {
      merchantRequestId: "merchant-1",
      checkoutRequestId: "checkout-1",
      resultCode: "1032",
      amountKes: null,
      receiptNumber: null,
      phone: null,
    },
  );
});
