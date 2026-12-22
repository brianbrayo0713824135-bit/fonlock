export type OverdueInstalmentInput = {
  sequence: number;
  amountCents: bigint;
  paidCents: bigint;
  dueAt: Date;
  waived: boolean;
};

export type RestrictionEvaluationInput = {
  agreementStatus: string;
  customerAcceptedAt: Date | null;
  gracePeriodDays: number;
  hasPendingPayment: boolean;
  isDeviceOwnerVerified: boolean;
  instalments: OverdueInstalmentInput[];
  now?: Date;
};

export type RestrictionEvaluation = {
  overdueCount: number;
  overdueCents: bigint;
  oldestDueAt: Date | null;
  eligibleForRestriction: boolean;
  reason: string;
};

export function evaluateRestrictionEligibility(
  input: RestrictionEvaluationInput,
): RestrictionEvaluation {
  const now = input.now ?? new Date();
  if (
    !Number.isInteger(input.gracePeriodDays) ||
    input.gracePeriodDays < 0 ||
    Number.isNaN(now.getTime())
  ) {
    throw new RangeError("Restriction evaluation inputs are invalid.");
  }

  const graceMs = input.gracePeriodDays * 24 * 60 * 60 * 1000;
  let overdueCount = 0;
  let overdueCents = 0n;
  let oldestDueAt: Date | null = null;

  for (const item of input.instalments) {
    if (
      item.amountCents <= 0n ||
      item.paidCents < 0n ||
      item.paidCents > item.amountCents ||
      Number.isNaN(item.dueAt.getTime())
    ) {
      throw new RangeError("Instalment data for restriction evaluation is invalid.");
    }
    if (item.waived) {
      continue;
    }
    const remaining = item.amountCents - item.paidCents;
    if (remaining === 0n) {
      continue;
    }
    const overdueAt = item.dueAt.getTime() + graceMs;
    if (now.getTime() > overdueAt) {
      overdueCount += 1;
      overdueCents += remaining;
      if (oldestDueAt === null || item.dueAt.getTime() < oldestDueAt.getTime()) {
        oldestDueAt = item.dueAt;
      }
    }
  }

  if (input.agreementStatus !== "ACTIVE") {
    return {
      overdueCount,
      overdueCents,
      oldestDueAt,
      eligibleForRestriction: false,
      reason: `Agreement status is ${input.agreementStatus}; only ACTIVE agreements may be restricted.`,
    };
  }
  if (input.customerAcceptedAt === null) {
    return {
      overdueCount,
      overdueCents,
      oldestDueAt,
      eligibleForRestriction: false,
      reason: "Customer has not recorded agreement acceptance.",
    };
  }
  if (input.hasPendingPayment) {
    return {
      overdueCount,
      overdueCents,
      oldestDueAt,
      eligibleForRestriction: false,
      reason: "A payment is currently pending verification.",
    };
  }
  if (!input.isDeviceOwnerVerified) {
    return {
      overdueCount,
      overdueCents,
      oldestDueAt,
      eligibleForRestriction: false,
      reason: "Device has not confirmed Android Device Owner status.",
    };
  }
  if (overdueCount === 0 || overdueCents === 0n) {
    return {
      overdueCount: 0,
      overdueCents: 0n,
      oldestDueAt: null,
      eligibleForRestriction: false,
      reason: "No unpaid instalments are past the agreed grace period.",
    };
  }

  return {
    overdueCount,
    overdueCents,
    oldestDueAt,
    eligibleForRestriction: true,
    reason: `${overdueCount} instalment(s) past the ${input.gracePeriodDays}-day grace period.`,
  };
}
