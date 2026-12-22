import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  accessCookieName,
  getAuthContextFromAccessToken,
  type AuthContext,
} from "@/lib/auth";

export async function requireBusinessPageContext(): Promise<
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
