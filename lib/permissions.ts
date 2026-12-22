import type { UserRole } from "@prisma/client";

export const BUSINESS_PERMISSIONS = [
  "dashboard.view",
  "customers.read",
  "customers.write",
  "devices.read",
  "devices.write",
  "agreements.read",
  "agreements.write",
  "payments.read",
  "payments.write",
  "reports.export",
  "business.settings",
] as const;

export type BusinessPermission = (typeof BUSINESS_PERMISSIONS)[number];

export const BUSINESS_PERMISSION_LABELS: Record<
  BusinessPermission,
  string
> = {
  "dashboard.view": "View dashboard summary and financial totals",
  "customers.read": "View customers",
  "customers.write": "Create and edit customers",
  "devices.read": "View device inventory and status",
  "devices.write": "Register devices and issue activation codes",
  "agreements.read": "View financing agreements",
  "agreements.write": "Create agreements and send acceptance links",
  "payments.read": "View payment history and receipts",
  "payments.write": "Initiate payment requests",
  "reports.export": "Export payment reports",
  "business.settings": "Manage business settings",
};

const BUSINESS_PERMISSION_SET = new Set<string>(BUSINESS_PERMISSIONS);

export function isBusinessPermission(
  value: unknown,
): value is BusinessPermission {
  return typeof value === "string" && BUSINESS_PERMISSION_SET.has(value);
}

export function hasBusinessPermission(
  role: UserRole,
  permissions: readonly string[],
  permission: BusinessPermission,
): boolean {
  return role === "BUSINESS_ADMIN" || permissions.includes(permission);
}

export function parseBusinessPermissions(
  value: unknown,
): BusinessPermission[] | null {
  if (!Array.isArray(value) || value.length > BUSINESS_PERMISSIONS.length) {
    return null;
  }
  if (!value.every(isBusinessPermission)) {
    return null;
  }
  return [...new Set(value)];
}
