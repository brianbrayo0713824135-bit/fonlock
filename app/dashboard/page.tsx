import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import {
  accessCookieName,
  getAuthContextFromAccessToken,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function MetricCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: number;
  detail: string;
}) {
  return (
    <article className="metric-card">
      <p>{label}</p>
      <strong>{value.toLocaleString("en-KE")}</strong>
      <span>{detail}</span>
    </article>
  );
}

export default async function DashboardPage() {
  const cookieStore = await cookies();
  const context = await getAuthContextFromAccessToken(
    cookieStore.get(accessCookieName())?.value,
  );
  if (!context) {
    redirect("/login");
  }

  if (context.role === "SUPER_ADMIN") {
    const [total, pending, active] = await Promise.all([
      prisma.business.count(),
      prisma.business.count({ where: { status: "PENDING" } }),
      prisma.business.count({ where: { status: "ACTIVE" } }),
    ]);

    return (
      <main className="dashboard-shell">
        <header className="dashboard-header">
          <a className="brand" href="/">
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
          <h1 className="dashboard-title">Super administrator</h1>
          <p className="dashboard-subtitle">
            Platform counts are read from the database; no sample records are shown.
          </p>
          <div className="metric-grid">
            <MetricCard label="Businesses" value={total} detail="Registered" />
            <MetricCard label="Awaiting review" value={pending} detail="Pending approval" />
            <MetricCard label="Active" value={active} detail="Approved businesses" />
          </div>
          <a className="dashboard-link-card" href="/dashboard/businesses">
            <span><strong>Manage businesses</strong><small>Review, suspend, or reactivate business accounts</small></span>
            <span aria-hidden="true">→</span>
          </a>
        </section>
      </main>
    );
  }

  if (!context.businessId) {
    redirect("/login");
  }

  const businessId = context.businessId;
  const [business, customers, devices, agreements, pendingPayments] =
    await Promise.all([
      prisma.business.findUnique({
        where: { id: businessId },
        select: { name: true },
      }),
      prisma.customer.count({ where: { businessId } }),
      prisma.device.count({ where: { businessId } }),
      prisma.financingAgreement.count({ where: { businessId } }),
      prisma.payment.count({ where: { businessId, status: "PENDING" } }),
    ]);

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <a className="brand" href="/">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span>FonLock</span>
        </a>
        <div className="dashboard-user">
          <span>{business?.name ?? "Business"}</span>
          <LogoutButton />
        </div>
      </header>
      <section className="dashboard-content">
        <p className="eyebrow">BUSINESS OVERVIEW</p>
        <h1 className="dashboard-title">{business?.name ?? "Dashboard"}</h1>
        <p className="dashboard-subtitle">
          Overview counts reflect this business only.
        </p>
        <div className="metric-grid">
          <MetricCard label="Customers" value={customers} detail="Registered" />
          <MetricCard label="Devices" value={devices} detail="Registered" />
          <MetricCard label="Agreements" value={agreements} detail="All statuses" />
          <MetricCard label="Payments" value={pendingPayments} detail="Awaiting confirmation" />
        </div>
        <div className="dashboard-link-grid">
          <a className="dashboard-link-card" href="/dashboard/customers">
            <span><strong>Customers</strong><small>Customer records and agreement history</small></span>
            <span aria-hidden="true">→</span>
          </a>
          <a className="dashboard-link-card" href="/dashboard/devices">
            <span><strong>Devices</strong><small>Assigned devices and enrolment status</small></span>
            <span aria-hidden="true">→</span>
          </a>
          <a className="dashboard-link-card" href="/dashboard/agreements">
            <span><strong>Financing agreements</strong><small>Schedules and agreement status</small></span>
            <span aria-hidden="true">→</span>
          </a>
          <a className="dashboard-link-card" href="/dashboard/payments">
            <span><strong>Payments</strong><small>Provider receipts and reconciliation status</small></span>
            <span aria-hidden="true">→</span>
          </a>
        </div>
      </section>
    </main>
  );
}
