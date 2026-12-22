import assert from "node:assert/strict";
import test from "node:test";
import { evaluateRestrictionEligibility } from "../lib/overdue";

const baseDate = new Date("2026-12-10T00:00:00.000Z");

test("never restricts agreements that are not active, unaccepted, pending payment, or non-Device-Owner", () => {
  const overdueItem = {
    sequence: 1,
    amountCents: 100_000n,
    paidCents: 0n,
    dueAt: new Date("2026-12-01T00:00:00.000Z"),
    waived: false,
  };

  assert.equal(
    evaluateRestrictionEligibility({
      agreementStatus: "DISPUTED",
      customerAcceptedAt: baseDate,
      gracePeriodDays: 0,
      hasPendingPayment: false,
      isDeviceOwnerVerified: true,
      instalments: [overdueItem],
      now: baseDate,
    }).eligibleForRestriction,
    false,
  );
  assert.equal(
    evaluateRestrictionEligibility({
      agreementStatus: "ACTIVE",
      customerAcceptedAt: null,
      gracePeriodDays: 0,
      hasPendingPayment: false,
      isDeviceOwnerVerified: true,
      instalments: [overdueItem],
      now: baseDate,
    }).eligibleForRestriction,
    false,
  );
  assert.equal(
    evaluateRestrictionEligibility({
      agreementStatus: "ACTIVE",
      customerAcceptedAt: baseDate,
      gracePeriodDays: 0,
      hasPendingPayment: true,
      isDeviceOwnerVerified: true,
      instalments: [overdueItem],
      now: baseDate,
    }).eligibleForRestriction,
    false,
  );
  assert.equal(
    evaluateRestrictionEligibility({
      agreementStatus: "ACTIVE",
      customerAcceptedAt: baseDate,
      gracePeriodDays: 0,
      hasPendingPayment: false,
      isDeviceOwnerVerified: false,
      instalments: [overdueItem],
      now: baseDate,
    }).eligibleForRestriction,
    false,
  );
});

test("respects grace period, paid, and waived instalments accurately", () => {
  const withinGrace = evaluateRestrictionEligibility({
    agreementStatus: "ACTIVE",
    customerAcceptedAt: new Date("2026-11-01T00:00:00.000Z"),
    gracePeriodDays: 3,
    hasPendingPayment: false,
    isDeviceOwnerVerified: true,
    instalments: [
      {
        sequence: 1,
        amountCents: 100_000n,
        paidCents: 100_000n,
        dueAt: new Date("2026-11-15T00:00:00.000Z"),
        waived: false,
      },
      {
        sequence: 2,
        amountCents: 100_000n,
        paidCents: 0n,
        dueAt: new Date("2026-12-01T00:00:00.000Z"),
        waived: true,
      },
      {
        sequence: 3,
        amountCents: 100_000n,
        paidCents: 20_000n,
        dueAt: new Date("2026-12-08T00:00:00.000Z"),
        waived: false,
      },
    ],
    now: new Date("2026-12-10T00:00:00.000Z"),
  });
  assert.equal(withinGrace.eligibleForRestriction, false);
  assert.equal(withinGrace.overdueCents, 0n);

  const pastGrace = evaluateRestrictionEligibility({
    agreementStatus: "ACTIVE",
    customerAcceptedAt: new Date("2026-11-01T00:00:00.000Z"),
    gracePeriodDays: 3,
    hasPendingPayment: false,
    isDeviceOwnerVerified: true,
    instalments: [
      {
        sequence: 3,
        amountCents: 100_000n,
        paidCents: 20_000n,
        dueAt: new Date("2026-12-08T00:00:00.000Z"),
        waived: false,
      },
    ],
    now: new Date("2026-12-12T00:00:00.000Z"),
  });
  assert.equal(pastGrace.eligibleForRestriction, true);
  assert.equal(pastGrace.overdueCount, 1);
  assert.equal(pastGrace.overdueCents, 80_000n);
});
