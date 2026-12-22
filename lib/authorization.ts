import type { UserRole } from "@prisma/client";

type BusinessPrincipal = {
  role: UserRole;
  businessId: string | null;
};

export class TenantAccessError extends Error {
  readonly statusCode = 403;

  constructor() {
    super("The authenticated user cannot access this business.");
    this.name = "TenantAccessError";
  }
}

export function requireBusinessScope(
  principal: BusinessPrincipal,
  requestedBusinessId: string,
): string {
  if (
    principal.role === "SUPER_ADMIN" ||
    principal.businessId === null ||
    principal.businessId !== requestedBusinessId
  ) {
    throw new TenantAccessError();
  }

  return principal.businessId;
}
