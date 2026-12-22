import { redirect } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import StaffManager, { type StaffRow } from "@/components/StaffManager";
import { requireBusinessPageContext } from "@/lib/page-auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export default async function StaffPage() {
  const context = await requireBusinessPageContext("dashboard.view");
  if (context.role !== "BUSINESS_ADMIN") {
    redirect("/dashboard");
  }

  const [business, records] = await Promise.all([
    prisma.business.findUnique({
      where: { id: context.businessId },
      select: { name: true },
    }),
    prisma.user.findMany({
      where: {
        businessId: context.businessId,
        role: "BUSINESS_STAFF",
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        fullName: true,
        jobTitle: true,
        email: true,
        permissions: true,
        isActive: true,
        createdAt: true,
      },
    }),
  ]);
  const staff: StaffRow[] = records.map((user) => ({
    ...user,
    createdAt: user.createdAt.toISOString(),
  }));

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <a className="brand" href="/dashboard">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span>FonLock</span>
        </a>
        <div className="dashboard-user">
          <span>{business?.name ?? "Business"}</span>
          <LogoutButton />
        </div>
      </header>
      <section className="dashboard-content">
        <p className="eyebrow">BUSINESS ADMINISTRATION</p>
        <h1 className="dashboard-title">Staff and permissions</h1>
        <p className="dashboard-subtitle">
          Staff remain part of this business. Permissions are checked by the
          server on dashboard pages and business APIs.
        </p>
        <StaffManager staff={staff} />
      </section>
    </main>
  );
}
