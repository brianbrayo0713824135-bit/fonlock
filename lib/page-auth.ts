import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  accessCookieName,
  getAuthContextFromAccessToken,
  type AuthContext,
} from "@/lib/auth";
import {
  hasBusinessPermission,
  type BusinessPermission,
} from "@/lib/permissions";

export async function requireBusinessPageContext(
  requiredPermission: BusinessPermission,
): Promise<
  AuthContext & { businessId: string }
> {
  const cookieStore = await cookies();
  const context = await getAuthContextFromAccessToken(
    cookieStore.get(accessCookieName())?.value,
  );
  if (!context) {
    redirect("/login");
  }
  if (context.role === "SUPER_ADMIN" || context.businessId === null) {
    redirect("/dashboard");
  }
  if (
    !hasBusinessPermission(
      context.role,
      context.permissions,
      requiredPermission,
    )
  ) {
    redirect("/dashboard");
  }
  return context as AuthContext & { businessId: string };
}

export async function requireSuperAdminPageContext(): Promise<AuthContext> {
  const cookieStore = await cookies();
  const context = await getAuthContextFromAccessToken(
    cookieStore.get(accessCookieName())?.value,
  );
  if (!context) {
    redirect("/login");
  }
  if (context.role !== "SUPER_ADMIN" || context.businessId !== null) {
    redirect("/dashboard");
  }
  return context;
}
