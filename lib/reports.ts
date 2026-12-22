const DAY_MS = 24 * 60 * 60 * 1000;
const NAIROBI_OFFSET_MS = 3 * 60 * 60 * 1000;

export const MAX_PAYMENT_REPORT_DAYS = 366;
export const MAX_PAYMENT_REPORT_ROWS = 5000;

export type NairobiDateRange = {
  start: Date;
  endExclusive: Date;
};

export type PaymentReportRow = {
  paymentId: string;
  createdAt: Date;
  customerName: string;
  agreementNumber: string;
  status: string;
  amount: string;
  currency: string;
  providerReference: string | null;
};

function nairobiMidnight(date: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const utcMidnight = Date.UTC(year, month - 1, day);
  const dateAtUtc = new Date(utcMidnight);
  if (
    dateAtUtc.getUTCFullYear() !== year ||
    dateAtUtc.getUTCMonth() !== month - 1 ||
    dateAtUtc.getUTCDate() !== day
  ) {
    return null;
  }
  return new Date(utcMidnight - NAIROBI_OFFSET_MS);
}

export function parseNairobiDateRange(
  from: string,
  to: string,
): NairobiDateRange | null {
  const start = nairobiMidnight(from);
  const finalDayStart = nairobiMidnight(to);
  if (!start || !finalDayStart || finalDayStart < start) {
    return null;
  }

  const endExclusive = new Date(finalDayStart.getTime() + DAY_MS);
  if (endExclusive.getTime() - start.getTime() > MAX_PAYMENT_REPORT_DAYS * DAY_MS) {
    return null;
  }
  return { start, endExclusive };
}

function csvCell(value: string): string {
  const safeValue = /^[\u0000-\u0020]*[=+\-@]/.test(value)
    ? `'${value}`
    : value;
  return `"${safeValue.replace(/"/g, '""')}"`;
}

export function buildPaymentReportCsv(rows: PaymentReportRow[]): string {
  const header = [
    "payment_id",
    "created_at_utc",
    "customer",
    "agreement_number",
    "status",
    "amount",
    "currency",
    "provider_receipt",
  ];
  const records = rows.map((row) =>
    [
      row.paymentId,
      row.createdAt.toISOString(),
      row.customerName,
      row.agreementNumber,
      row.status,
      row.amount,
      row.currency,
      row.providerReference ?? "",
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.map(csvCell).join(","), ...records].join("\r\n");
}
