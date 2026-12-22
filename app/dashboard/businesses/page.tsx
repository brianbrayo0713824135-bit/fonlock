import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import BusinessList, {
  type BusinessRow,
} from "@/components/BusinessList";
import LogoutButton from "@/components/LogoutButton";
import {
  accessCookieName,
  getAuthContextFromAccessToken,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export default async function BusinessesPage() {
  const cookieStore = await cookies();
  const context = await getAuthContextFromAccessToken(
    cookieStore.get(accessCookieName())?.value,
  );
  if (!context) {
    redirect("/login");
  }
  if (context.role !== "SUPER_ADMIN") {
    redirect("/dashboard");
  }

  const records = await prisma.business.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
    select: {
      id: true,
      name: true,
      phone: true,
      registrationNumber: true,
      status: true,
      createdAt: true,
      _count: {
        select: {
          customers: true,
          devices: true,
          agreements: true,
          payments: true,
        },
      },
    },
  });
  const businesses: BusinessRow[] = records.map((business) => ({
    ...business,
    createdAt: business.createdAt.toISOString(),
  }));

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <a className="brand" href="/dashboard">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span>FonLock</span>
        </a>
        <div className="dashboard-user">
          <span>Platform administration</span>
          <LogoutButton />
        </div>
      </header>
      <section className="dashboard-content">
        <p className="eyebrow">PLATFORM</p>
        <h1 className="dashboard-title">Businesses</h1>
        <p className="dashboard-subtitle">
          Review registration requests and manage active business accounts.
        </p>
        <BusinessList businesses={businesses} />
      </section>
    </main>
  );
}
