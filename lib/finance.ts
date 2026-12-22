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
