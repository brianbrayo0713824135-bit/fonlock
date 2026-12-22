export type CustomerInput = {
  fullName: string;
  phone: string;
  email: string | null;
};

function normalizeCustomerPhone(value: string): string | null {
  const compact = value.trim().replace(/[\s-]/g, "");
  if (/^\+254[17]\d{8}$/.test(compact)) {
    return compact;
  }
  if (/^254[17]\d{8}$/.test(compact)) {
    return `+${compact}`;
  }
  if (/^0[17]\d{8}$/.test(compact)) {
    return `+254${compact.slice(1)}`;
  }
  return null;
}

export function parseCustomerInput(value: unknown): CustomerInput | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const input = value as Record<string, unknown>;
  if (
    typeof input.fullName !== "string" ||
    typeof input.phone !== "string" ||
    (input.email !== undefined && typeof input.email !== "string")
  ) {
    return null;
  }

  const fullName = input.fullName.trim();
  const phone = normalizeCustomerPhone(input.phone);
  const email =
    typeof input.email === "string" && input.email.trim()
      ? input.email.trim().toLowerCase()
      : null;
  if (
    fullName.length < 2 ||
    fullName.length > 120 ||
    phone === null ||
    (email !== null &&
      (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))
  ) {
    return null;
  }
  return { fullName, phone, email };
}

export function parseCustomerInputWithError(
  value: unknown,
): { ok: true; data: CustomerInput } | { ok: false; error: string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, error: "Request body must be a JSON object." };
  }

  const input = value as Record<string, unknown>;
  if (typeof input.fullName !== "string") {
    return { ok: false, error: "Full name is required." };
  }
  const fullName = input.fullName.trim();
  if (fullName.length < 2 || fullName.length > 120) {
    return { ok: false, error: "Full name must be between 2 and 120 characters." };
  }

  if (typeof input.phone !== "string") {
    return { ok: false, error: "Phone number is required." };
  }
  const phone = normalizeCustomerPhone(input.phone);
  if (phone === null) {
    return {
      ok: false,
      error: "Use a valid Kenyan mobile number (e.g. +254712345678 or 0712345678).",
    };
  }

  if (input.email !== undefined && typeof input.email !== "string") {
    return { ok: false, error: "Email must be a text value." };
  }
  const email =
    typeof input.email === "string" && input.email.trim()
      ? input.email.trim().toLowerCase()
      : null;
  if (
    email !== null &&
    (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  ) {
    return { ok: false, error: "Enter a valid email address." };
  }

  return { ok: true, data: { fullName, phone, email } };
}
