export type CustomerInput = {
  fullName: string;
  phone: string;
  email: string | null;
};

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
  const phone = input.phone.trim();
  const email =
    typeof input.email === "string" && input.email.trim()
      ? input.email.trim().toLowerCase()
      : null;
  if (
    fullName.length < 2 ||
    fullName.length > 120 ||
    !/^\+254[17]\d{8}$/.test(phone) ||
    (email !== null &&
      (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))
  ) {
    return null;
  }
  return { fullName, phone, email };
}
