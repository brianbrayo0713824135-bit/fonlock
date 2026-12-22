import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPaymentReportCsv,
  parseNairobiDateRange,
} from "../lib/reports";

test("report date ranges use Nairobi midnight and include the full end date", () => {
  const range = parseNairobiDateRange("2026-03-01", "2026-03-01");
  assert.ok(range);
  assert.equal(range.start.toISOString(), "2026-02-28T21:00:00.000Z");
  assert.equal(range.endExclusive.toISOString(), "2026-03-01T21:00:00.000Z");
});

test("report date ranges reject invalid, reversed, and excessive dates", () => {
  assert.equal(parseNairobiDateRange("2026-02-30", "2026-03-01"), null);
  assert.equal(parseNairobiDateRange("2026-03-02", "2026-03-01"), null);
  assert.equal(parseNairobiDateRange("2025-01-01", "2026-01-02"), null);
});

test("CSV output quotes delimiters and neutralizes spreadsheet formulas", () => {
  const csv = buildPaymentReportCsv([
    {
      paymentId: "payment-1",
      createdAt: new Date("2026-03-01T12:00:00.000Z"),
      customerName: '=HYPERLINK("https://example.test")',
      agreementNumber: "A,1",
      status: "CONFIRMED",
      amount: "12.00",
      currency: "KES",
      providerReference: null,
    },
  ]);
  assert.match(csv, /"'=HYPERLINK\(""https:\/\/example\.test""\)"/);
  assert.match(csv, /"A,1"/);
  assert.match(csv, /"2026-03-01T12:00:00\.000Z"/);
});
