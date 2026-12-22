export type BusinessSettingsInput = {
  name: string;
  phone: string;
  registrationNumber: string | null;
};

export function parseBusinessSettingsInput(
  value: unknown,
): BusinessSettingsInput | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const input = value as Record<string, unknown>;
  if (
    typeof input.name !== "string" ||
    typeof input.phone !== "string" ||
    (input.registrationNumber !== undefined &&
      typeof input.registrationNumber !== "string")
  ) {
    return null;
  }

  const name = input.name.trim();
  const phone = input.phone.trim();
  const registrationNumber =
    typeof input.registrationNumber === "string" &&
    input.registrationNumber.trim()
      ? input.registrationNumber.trim()
      : null;
  if (
    name.length < 2 ||
    name.length > 120 ||
    !/^\+254[17]\d{8}$/.test(phone) ||
    (registrationNumber !== null && registrationNumber.length > 64)
  ) {
    return null;
  }
  return { name, phone, registrationNumber };
}
