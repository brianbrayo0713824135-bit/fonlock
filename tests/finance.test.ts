import assert from "node:assert/strict";
import test from "node:test";
import {
  allocatePaymentAcrossInstalments,
  getInstalmentDisplayStatus,
  MAX_SCHEDULED_INSTALMENTS,
  parseKesAmount,
  planInstalments,
  summarizeRepaymentSchedule,
} from "../lib/finance";

test("amount parsing keeps decimal values exact", () => {
  assert.equal(parseKesAmount("1.01"), 101n);
  assert.equal(parseKesAmount("100"), 10000n);
  assert.equal(parseKesAmount("0.5"), 50n);
  assert.equal(parseKesAmount("1.001"), null);
  assert.equal(parseKesAmount("-1.00"), null);
});

test("last instalment is reduced to the exact remaining balance", () => {
  const schedule = planInstalments(
    1050n,
    500n,
    "WEEKLY",
    new Date("2026-01-01T00:00:00.000Z"),
  );

  assert.deepEqual(
    schedule.map((instalment) => instalment.amount),
    ["5.00", "5.00", "0.50"],
  );
  assert.equal(schedule[0].dueAt.toISOString(), "2026-01-08T00:00:00.000Z");
});

test("monthly due dates clamp at month end without drifting", () => {
  const schedule = planInstalments(
    300n,
    100n,
    "MONTHLY",
    new Date("2026-01-31T00:00:00.000Z"),
  );

  assert.deepEqual(
    schedule.map((instalment) => instalment.dueAt.toISOString()),
    [
      "2026-02-28T00:00:00.000Z",
      "2026-03-31T00:00:00.000Z",
      "2026-04-30T00:00:00.000Z",
    ],
  );
});

test("zero financed amount creates no instalment rows", () => {
  assert.deepEqual(
    planInstalments(
      0n,
      100n,
      "DAILY",
      new Date("2026-01-01T00:00:00.000Z"),
    ),
    [],
  );
});

test("schedule row count is capped", () => {
  assert.throws(
    () =>
      planInstalments(
        BigInt(MAX_SCHEDULED_INSTALMENTS + 1),
        1n,
        "DAILY",
        new Date("2026-01-01T00:00:00.000Z"),
      ),
    RangeError,
  );
});

test("partial payments allocate exactly across the oldest instalments first", () => {
  assert.deepEqual(
    allocatePaymentAcrossInstalments(1500n, [
      { id: "first", amountCents: 1000n, allocatedCents: 500n },
      { id: "second", amountCents: 1000n, allocatedCents: 0n },
    ]),
    [
      { instalmentId: "first", amountCents: 500n },
      { instalmentId: "second", amountCents: 1000n },
    ],
  );
  assert.throws(
    () =>
      allocatePaymentAcrossInstalments(501n, [
        { id: "last", amountCents: 1000n, allocatedCents: 500n },
      ]),
    RangeError,
  );
});

test("repayment summary separates paid, waived, and outstanding amounts", () => {
  const summary = summarizeRepaymentSchedule(10_000n, [
    {
      sequence: 1,
      amountCents: 2_000n,
      paidCents: 2_000n,
      dueAt: new Date("2026-01-01T00:00:00.000Z"),
      waived: false,
    },
    {
      sequence: 2,
      amountCents: 3_000n,
      paidCents: 0n,
      dueAt: new Date("2026-01-08T00:00:00.000Z"),
      waived: true,
    },
    {
      sequence: 3,
      amountCents: 5_000n,
      paidCents: 0n,
      dueAt: new Date("2026-01-15T00:00:00.000Z"),
      waived: false,
    },
  ]);

  assert.equal(summary.paidCents, 2_000n);
  assert.equal(summary.waivedCents, 3_000n);
  assert.equal(summary.outstandingCents, 5_000n);
  assert.equal(summary.progressPercent, 50);
  assert.equal(summary.nextInstalment?.sequence, 3);
});

test("overdue display respects the agreement grace period", () => {
  const dueAt = new Date("2026-01-01T00:00:00.000Z");
  assert.equal(
    getInstalmentDisplayStatus(
      1_000n,
      0n,
      dueAt,
      3,
      false,
      new Date("2026-01-04T00:00:00.000Z"),
    ),
    "SCHEDULED",
  );
  assert.equal(
    getInstalmentDisplayStatus(
      1_000n,
      200n,
      dueAt,
      3,
      false,
      new Date("2026-01-05T00:00:00.000Z"),
    ),
    "OVERDUE",
  );
  assert.equal(
    getInstalmentDisplayStatus(
      1_000n,
      1_000n,
      dueAt,
      0,
      false,
      new Date("2026-01-05T00:00:00.000Z"),
    ),
    "PAID",
  );
});
