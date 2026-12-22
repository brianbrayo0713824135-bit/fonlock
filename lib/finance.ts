export type InstalmentFrequency = "DAILY" | "WEEKLY" | "MONTHLY";

export type PlannedInstalment = {
  sequence: number;
  amount: string;
  dueAt: Date;
};

export type InstalmentBalance = {
  id: string;
  amountCents: bigint;
  allocatedCents: bigint;
};

export type PlannedPaymentAllocation = {
  instalmentId: string;
  amountCents: bigint;
};

export type RepaymentScheduleItem = {
  sequence: number;
  amountCents: bigint;
  paidCents: bigint;
  dueAt: Date;
  waived: boolean;
};

export type RepaymentSummary = {
  paidCents: bigint;
  outstandingCents: bigint;
  waivedCents: bigint;
  progressPercent: number;
  nextInstalment: RepaymentScheduleItem | null;
};

export const MAX_SCHEDULED_INSTALMENTS = 1200;

export function parseKesAmount(value: unknown): bigint | null {
  if (
    typeof value !== "string" ||
    !/^(0|[1-9]\d{0,9})(?:\.(\d{1,2}))?$/.test(value)
  ) {
    return null;
  }

  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function formatKesCents(cents: bigint): string {
  const whole = cents / 100n;
  const fraction = String(cents % 100n).padStart(2, "0");
  return `${whole}.${fraction}`;
}

export function summarizeRepaymentSchedule(
  financedAmountCents: bigint,
  instalments: RepaymentScheduleItem[],
): RepaymentSummary {
  if (financedAmountCents < 0n) {
    throw new RangeError("Financed amount cannot be negative.");
  }

  let scheduledCents = 0n;
  let paidCents = 0n;
  let outstandingCents = 0n;
  let waivedCents = 0n;
  let nextInstalment: RepaymentScheduleItem | null = null;

  for (const instalment of instalments) {
    if (
      !Number.isInteger(instalment.sequence) ||
      instalment.sequence < 1 ||
      instalment.amountCents <= 0n ||
      instalment.paidCents < 0n ||
      instalment.paidCents > instalment.amountCents ||
      Number.isNaN(instalment.dueAt.getTime())
    ) {
      throw new RangeError("Instalment repayment data is invalid.");
    }

    scheduledCents += instalment.amountCents;
    paidCents += instalment.paidCents;
    if (instalment.waived) {
      waivedCents += instalment.amountCents - instalment.paidCents;
      continue;
    }

    const remainingCents = instalment.amountCents - instalment.paidCents;
    outstandingCents += remainingCents;
    if (
      remainingCents > 0n &&
      (nextInstalment === null ||
        instalment.sequence < nextInstalment.sequence)
    ) {
      nextInstalment = instalment;
    }
  }

  if (scheduledCents !== financedAmountCents) {
    throw new RangeError("Instalment schedule does not match the financed amount.");
  }

  const resolvedCents = paidCents + waivedCents;
  const progressPercent =
    financedAmountCents === 0n
      ? 100
      : Number((resolvedCents * 100n) / financedAmountCents);

  return {
    paidCents,
    outstandingCents,
    waivedCents,
    progressPercent,
    nextInstalment,
  };
}

export function getInstalmentDisplayStatus(
  amountCents: bigint,
  paidCents: bigint,
  dueAt: Date,
  gracePeriodDays: number,
  waived = false,
  now = new Date(),
): "SCHEDULED" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "WAIVED" {
  if (
    amountCents <= 0n ||
    paidCents < 0n ||
    paidCents > amountCents ||
    Number.isNaN(dueAt.getTime()) ||
    !Number.isInteger(gracePeriodDays) ||
    gracePeriodDays < 0 ||
    Number.isNaN(now.getTime())
  ) {
    throw new RangeError("Instalment status inputs are invalid.");
  }
  if (waived) {
    return "WAIVED";
  }
  if (paidCents === amountCents) {
    return "PAID";
  }
  const overdueAt =
    dueAt.getTime() + gracePeriodDays * 24 * 60 * 60 * 1000;
  if (now.getTime() > overdueAt) {
    return "OVERDUE";
  }
  return paidCents > 0n ? "PARTIALLY_PAID" : "SCHEDULED";
}

export function allocatePaymentAcrossInstalments(
  paymentCents: bigint,
  instalments: InstalmentBalance[],
): PlannedPaymentAllocation[] {
  if (paymentCents <= 0n) {
    throw new RangeError("Payment amount must be positive.");
  }

  let remaining = paymentCents;
  const allocations: PlannedPaymentAllocation[] = [];
  for (const instalment of instalments) {
    if (
      instalment.amountCents < 0n ||
      instalment.allocatedCents < 0n ||
      instalment.allocatedCents > instalment.amountCents
    ) {
      throw new RangeError("Instalment allocation data is invalid.");
    }
    if (remaining === 0n) {
      break;
    }

    const outstanding = instalment.amountCents - instalment.allocatedCents;
    if (outstanding === 0n) {
      continue;
    }
    const allocation = remaining < outstanding ? remaining : outstanding;
    allocations.push({ instalmentId: instalment.id, amountCents: allocation });
    remaining -= allocation;
  }

  if (remaining > 0n) {
    throw new RangeError("Payment exceeds the remaining instalment balance.");
  }
  return allocations;
}

function dueDate(
  startsAt: Date,
  frequency: InstalmentFrequency,
  sequence: number,
): Date {
  if (frequency === "DAILY") {
    return new Date(startsAt.getTime() + sequence * 24 * 60 * 60 * 1000);
  }
  if (frequency === "WEEKLY") {
    return new Date(startsAt.getTime() + sequence * 7 * 24 * 60 * 60 * 1000);
  }

  const targetMonth = startsAt.getUTCMonth() + sequence;
  const year = startsAt.getUTCFullYear() + Math.floor(targetMonth / 12);
  const month = targetMonth % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      year,
      month,
      Math.min(startsAt.getUTCDate(), lastDay),
      startsAt.getUTCHours(),
      startsAt.getUTCMinutes(),
      startsAt.getUTCSeconds(),
      startsAt.getUTCMilliseconds(),
    ),
  );
}

export function planInstalments(
  financedAmountCents: bigint,
  instalmentAmountCents: bigint,
  frequency: InstalmentFrequency,
  startsAt: Date,
): PlannedInstalment[] {
  if (
    financedAmountCents < 0n ||
    instalmentAmountCents <= 0n ||
    Number.isNaN(startsAt.getTime())
  ) {
    throw new RangeError("Financing schedule inputs are invalid.");
  }
  if (
    frequency !== "DAILY" &&
    frequency !== "WEEKLY" &&
    frequency !== "MONTHLY"
  ) {
    throw new RangeError("Instalment frequency is invalid.");
  }
  if (financedAmountCents === 0n) {
    return [];
  }

  const count = Number(
    (financedAmountCents + instalmentAmountCents - 1n) /
      instalmentAmountCents,
  );
  if (count > MAX_SCHEDULED_INSTALMENTS) {
    throw new RangeError(
      `A schedule cannot exceed ${MAX_SCHEDULED_INSTALMENTS} instalments.`,
    );
  }

  const schedule: PlannedInstalment[] = [];
  let remaining = financedAmountCents;
  for (let sequence = 1; sequence <= count; sequence += 1) {
    const amount =
      remaining < instalmentAmountCents
        ? remaining
        : instalmentAmountCents;
    schedule.push({
      sequence,
      amount: formatKesCents(amount),
      dueAt: dueDate(startsAt, frequency, sequence),
    });
    remaining -= amount;
  }
  return schedule;
}
