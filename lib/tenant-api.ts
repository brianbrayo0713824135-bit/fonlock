import type { NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { requireBusinessScope } from "@/lib/authorization";
import {
  hasBusinessPermission,
  type BusinessPermission,
} from "@/lib/permissions";

export type TenantActor = {
  businessId: string;
  userId: string;
  role: "BUSINESS_ADMIN" | "BUSINESS_STAFF";
};

export type TenantActorResult =
  | { ok: true; actor: TenantActor }
  | { ok: false; status: 401 | 403 };

export async function getTenantActor(
  request: NextRequest,
  requiredPermission: BusinessPermission,
): Promise<TenantActorResult> {
  const context = await getAuthContext(request);
  if (!context) {
    return { ok: false, status: 401 };
  }
  if (context.role === "SUPER_ADMIN" || context.businessId === null) {
    return { ok: false, status: 403 };
  }
  if (
    !hasBusinessPermission(
      context.role,
      context.permissions,
      requiredPermission,
    )
  ) {
    return { ok: false, status: 403 };
  }

  return {
    ok: true,
    actor: {
      businessId: requireBusinessScope(context, context.businessId),
      userId: context.userId,
      role: context.role,
    },
  };
}
