import CustomerManager, {
  type CustomerRow,
} from "@/components/CustomerManager";
import LogoutButton from "@/components/LogoutButton";
import { requireBusinessPageContext } from "@/lib/page-auth";
import { hasBusinessPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export default async function CustomersPage() {
  const context = await requireBusinessPageContext("customers.read");
  const records = await prisma.customer.findMany({
    where: { businessId: context.businessId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      reference: true,
      createdAt: true,
    },
  });
  const customers: CustomerRow[] = records.map((customer) => ({
    ...customer,
    createdAt: customer.createdAt.toISOString(),
  }));
  const business = await prisma.business.findUnique({
    where: { id: context.businessId },
    select: { name: true },
  });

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
        <p className="eyebrow">BUSINESS MANAGEMENT</p>
        <h1 className="dashboard-title">Customers</h1>
        <p className="dashboard-subtitle">
          Customer records are isolated to your business.
        </p>
        <CustomerManager
          canManage={hasBusinessPermission(
            context.role,
            context.permissions,
            "customers.write",
          )}
          customers={customers}
        />
      </section>
    </main>
  );
}
