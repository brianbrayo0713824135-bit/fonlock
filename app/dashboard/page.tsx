import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import LogoutButton from "@/components/LogoutButton";
import {
  accessCookieName,
  getAuthContextFromAccessToken,
} from "@/lib/auth";
import { formatKesCents, parseKesAmount } from "@/lib/finance";
import { hasBusinessPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function MetricCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: number | string;
  detail: string;
}) {
  return (
    <article className="metric-card">
      <p>{label}</p>
      <strong>
        {typeof value === "number" ? value.toLocaleString("en-KE") : value}
      </strong>
      <span>{detail}</span>
    </article>
  );
}

function amountCents(value: Prisma.Decimal | null): bigint {
  const cents = parseKesAmount(value?.toFixed(2) ?? "0.00");
  if (cents === null) {
    throw new Error("Stored dashboard payment amount is invalid.");
  }
  return cents;
}

function nairobiDayBounds(now: Date): { start: Date; end: Date } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";
  const start = new Date(
    `${part("year")}-${part("month")}-${part("day")}T00:00:00+03:00`,
  );
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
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
    const [
      businessGroups,
      customers,
      deviceGroups,
      agreementGroups,
      paymentGroups,
      recentAudit,
    ] = await Promise.all([
      prisma.business.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      prisma.customer.count(),
      prisma.device.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      prisma.financingAgreement.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      prisma.payment.groupBy({
        by: ["status"],
        _count: { _all: true },
        _sum: { amount: true },
      }),
      prisma.auditLog.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 10,
        select: {
          id: true,
          action: true,
          targetType: true,
          targetId: true,
          createdAt: true,
        },
      }),
    ]);
    const businesses = new Map(
      businessGroups.map((group) => [group.status, group._count._all]),
    );
    const devicesByStatus = new Map(
      deviceGroups.map((group) => [group.status, group._count._all]),
    );
    const agreementsByStatus = new Map(
      agreementGroups.map((group) => [group.status, group._count._all]),
    );
    const paymentsByStatus = new Map(
      paymentGroups.map((group) => [
        group.status,
        { count: group._count._all, amount: group._sum.amount },
      ]),
    );
    const totalBusinesses = [...businesses.values()].reduce(
      (total, count) => total + count,
      0,
    );
    const confirmedPayments = paymentsByStatus.get("CONFIRMED");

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
            Platform statistics and recent audit events are read from the database.
          </p>
          <div className="metric-grid">
            <MetricCard label="Businesses" value={totalBusinesses} detail="Registered" />
            <MetricCard label="Awaiting review" value={businesses.get("PENDING") ?? 0} detail="Pending approval" />
            <MetricCard label="Active businesses" value={businesses.get("ACTIVE") ?? 0} detail="Approved" />
            <MetricCard label="Suspended" value={businesses.get("SUSPENDED") ?? 0} detail="Business accounts" />
            <MetricCard label="Customers" value={customers} detail="Across all businesses" />
            <MetricCard label="Devices" value={[...devicesByStatus.values()].reduce((total, count) => total + count, 0)} detail="Registered" />
            <MetricCard label="Active agreements" value={agreementsByStatus.get("ACTIVE") ?? 0} detail="Financing" />
            <MetricCard label="Payments received" value={`KES ${formatKesCents(amountCents(confirmedPayments?.amount ?? null))}`} detail={`${confirmedPayments?.count ?? 0} confirmed transactions`} />
            <MetricCard label="Failed payments" value={paymentsByStatus.get("FAILED")?.count ?? 0} detail="Require review" />
          </div>
          <a className="dashboard-link-card" href="/dashboard/businesses">
            <span><strong>Manage businesses</strong><small>Review, suspend, or reactivate business accounts</small></span>
            <span aria-hidden="true">→</span>
          </a>
          <section className="records-panel" aria-labelledby="audit-events-title">
            <h2 id="audit-events-title">Recent platform activity</h2>
            {recentAudit.length === 0 ? (
              <p className="empty-state">No audit events have been recorded.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th>Time</th><th>Action</th><th>Target</th></tr>
                  </thead>
                  <tbody>
                    {recentAudit.map((event) => (
                      <tr key={event.id}>
                        <td>{event.createdAt.toLocaleString("en-KE", { timeZone: "Africa/Nairobi" })}</td>
                        <td>{event.action}</td>
                        <td>{event.targetType}{event.targetId ? <small>{event.targetId}</small> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </section>
      </main>
    );
  }

  if (!context.businessId) {
    redirect("/login");
  }

  if (
    !hasBusinessPermission(
      context.role,
      context.permissions,
      "dashboard.view",
    )
  ) {
    return (
      <main className="dashboard-shell">
        <header className="dashboard-header">
          <a className="brand" href="/">
            <span className="brand-mark" aria-hidden="true">F</span>
            <span>FonLock</span>
          </a>
          <LogoutButton />
        </header>
        <section className="dashboard-content">
          <h1 className="dashboard-title">Dashboard access is restricted</h1>
          <p className="dashboard-subtitle">
            Ask your business administrator to grant dashboard access.
          </p>
        </section>
      </main>
    );
  }

  const businessId = context.businessId;
  const canReadAgreements = hasBusinessPermission(
    context.role,
    context.permissions,
    "agreements.read",
  );
  const canReadPayments = hasBusinessPermission(
    context.role,
    context.permissions,
    "payments.read",
  );
  const now = new Date();
  const { start: todayStart, end: tomorrowStart } = nairobiDayBounds(now);
  const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const [
    business,
    customers,
    deviceGroups,
    agreementGroups,
    paymentGroups,
    repaymentBalances,
    todayCollections,
    upcomingInstallments,
    recentPayments,
  ] =
    await Promise.all([
      prisma.business.findUnique({
        where: { id: businessId },
        select: { name: true },
      }),
      prisma.customer.count({ where: { businessId } }),
      prisma.device.groupBy({
        by: ["status"],
        where: { businessId },
        _count: { _all: true },
      }),
      prisma.financingAgreement.groupBy({
        by: ["status"],
        where: { businessId },
        _count: { _all: true },
      }),
      prisma.payment.groupBy({
        by: ["status"],
        where: { businessId },
        _count: { _all: true },
        _sum: { amount: true },
      }),
      prisma.$queryRaw<
        Array<{ outstanding: Prisma.Decimal; overdue: number }>
      >(Prisma.sql`
        WITH installment_balances AS (
          SELECT
            i."id",
            i."amount",
            i."dueAt",
            a."gracePeriodDays",
            GREATEST(
              i."amount" - COALESCE(
                SUM(pa."amount") FILTER (
                  WHERE p."status" = 'CONFIRMED'::"PaymentStatus"
                ),
                0
              ),
              0
            ) AS "remaining"
          FROM "Instalment" i
          JOIN "FinancingAgreement" a
            ON a."businessId" = i."businessId"
            AND a."id" = i."agreementId"
          LEFT JOIN "PaymentAllocation" pa
            ON pa."businessId" = i."businessId"
            AND pa."instalmentId" = i."id"
          LEFT JOIN "Payment" p
            ON p."businessId" = pa."businessId"
            AND p."id" = pa."paymentId"
          WHERE i."businessId" = ${businessId}::uuid
            AND a."status" = 'ACTIVE'::"AgreementStatus"
            AND i."status" NOT IN (
              'PAID'::"InstalmentStatus",
              'WAIVED'::"InstalmentStatus"
            )
          GROUP BY i."id", a."gracePeriodDays"
        )
        SELECT
          COALESCE(SUM("remaining"), 0) AS "outstanding",
          COUNT(*) FILTER (
            WHERE "remaining" > 0
              AND "dueAt" + "gracePeriodDays" * INTERVAL '1 day' < ${now}
          )::int AS "overdue"
        FROM installment_balances
      `),
      prisma.payment.aggregate({
        where: {
          businessId,
          status: "CONFIRMED",
          confirmedAt: { gte: todayStart, lt: tomorrowStart },
        },
        _sum: { amount: true },
      }),
      canReadAgreements ? prisma.instalment.findMany({
        where: {
          businessId,
          status: { in: ["SCHEDULED", "PARTIALLY_PAID"] },
          dueAt: { gte: now, lt: nextWeek },
          agreement: { status: "ACTIVE" },
        },
        orderBy: [{ dueAt: "asc" }, { id: "asc" }],
        take: 10,
        select: {
          id: true,
          amount: true,
          dueAt: true,
          allocations: {
            where: { payment: { status: "CONFIRMED" } },
            select: { amount: true },
          },
          agreement: {
            select: {
              agreementNumber: true,
              customer: { select: { fullName: true } },
            },
          },
        },
      }) : Promise.resolve([]),
      canReadPayments ? prisma.payment.findMany({
        where: { businessId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 10,
        select: {
          id: true,
          amount: true,
          currency: true,
          status: true,
          providerReference: true,
          createdAt: true,
          agreement: {
            select: {
              agreementNumber: true,
              customer: { select: { fullName: true } },
            },
          },
        },
      }) : Promise.resolve([]),
    ]);
  const deviceCounts = new Map(
    deviceGroups.map((group) => [group.status, group._count._all]),
  );
  const agreementCounts = new Map(
    agreementGroups.map((group) => [group.status, group._count._all]),
  );
  const paymentCounts = new Map(
    paymentGroups.map((group) => [
      group.status,
      { count: group._count._all, amount: group._sum.amount },
    ]),
  );
  const repaymentBalance = repaymentBalances[0];
  if (!repaymentBalance) {
    throw new Error("Dashboard repayment balances could not be calculated.");
  }
  const outstandingCents = amountCents(repaymentBalance.outstanding);
  const overdueInstallments = repaymentBalance.overdue;
  const totalDevices = [...deviceCounts.values()].reduce(
    (total, count) => total + count,
    0,
  );
  const confirmedPayments = paymentCounts.get("CONFIRMED");
  const upcoming = upcomingInstallments.map((instalment) => ({
    ...instalment,
    outstandingCents:
      amountCents(instalment.amount) -
      instalment.allocations.reduce(
        (total, allocation) => total + amountCents(allocation.amount),
        0n,
      ),
  }));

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
          <MetricCard label="Devices" value={totalDevices} detail="Registered" />
          <MetricCard label="Awaiting activation" value={deviceCounts.get("REGISTERED") ?? 0} detail="Registered, not enrolled" />
          <MetricCard label="Restricted devices" value={deviceCounts.get("RESTRICTED") ?? 0} detail="Device status" />
          <MetricCard label="Active agreements" value={agreementCounts.get("ACTIVE") ?? 0} detail="Financing" />
          <MetricCard label="Outstanding balance" value={`KES ${formatKesCents(outstandingCents)}`} detail="Active agreements" />
          <MetricCard label="Overdue instalments" value={overdueInstallments} detail="Past due, unpaid" />
          <MetricCard label="Payments received" value={`KES ${formatKesCents(amountCents(confirmedPayments?.amount ?? null))}`} detail={`${confirmedPayments?.count ?? 0} confirmed transactions`} />
          <MetricCard label="Today's collections" value={`KES ${formatKesCents(amountCents(todayCollections._sum.amount))}`} detail="Confirmed in Nairobi time" />
          <MetricCard label="Payments pending" value={paymentCounts.get("PENDING")?.count ?? 0} detail="Not yet confirmed" />
        </div>
        <div className="dashboard-link-grid">
          {hasBusinessPermission(context.role, context.permissions, "customers.read") ? (
            <a className="dashboard-link-card" href="/dashboard/customers">
              <span><strong>Customers</strong><small>Customer records and agreement history</small></span>
              <span aria-hidden="true">→</span>
            </a>
          ) : null}
          {hasBusinessPermission(context.role, context.permissions, "devices.read") ? (
            <a className="dashboard-link-card" href="/dashboard/devices">
              <span><strong>Devices</strong><small>Assigned devices and enrolment status</small></span>
              <span aria-hidden="true">→</span>
            </a>
          ) : null}
          {hasBusinessPermission(context.role, context.permissions, "devices.read") ? (
            <a className="dashboard-link-card" href="/dashboard/activations">
              <span><strong>Device activation</strong><small>Create, copy, revoke and review one-time codes</small></span>
              <span aria-hidden="true">→</span>
            </a>
          ) : null}
          {hasBusinessPermission(context.role, context.permissions, "agreements.read") ? (
            <a className="dashboard-link-card" href="/dashboard/agreements">
              <span><strong>Financing agreements</strong><small>Schedules and agreement status</small></span>
              <span aria-hidden="true">→</span>
            </a>
          ) : null}
          {hasBusinessPermission(context.role, context.permissions, "payments.read") ? (
            <a className="dashboard-link-card" href="/dashboard/payments">
              <span><strong>Payments</strong><small>Provider receipts and reconciliation status</small></span>
              <span aria-hidden="true">→</span>
            </a>
          ) : null}
          {hasBusinessPermission(context.role, context.permissions, "reports.export") ? (
            <a className="dashboard-link-card" href="/dashboard/reports">
              <span><strong>Reports</strong><small>Export a date-bounded payment ledger</small></span>
              <span aria-hidden="true">→</span>
            </a>
          ) : null}
          {hasBusinessPermission(context.role, context.permissions, "business.settings") ? (
            <a className="dashboard-link-card" href="/dashboard/settings">
              <span><strong>Business settings</strong><small>Update organization contact details</small></span>
              <span aria-hidden="true">→</span>
            </a>
          ) : null}
          {context.role === "BUSINESS_ADMIN" ? (
            <a className="dashboard-link-card" href="/dashboard/staff">
              <span><strong>Staff and permissions</strong><small>Manage employees and account access</small></span>
              <span aria-hidden="true">→</span>
            </a>
          ) : null}
          {hasBusinessPermission(context.role, context.permissions, "dashboard.view") ? (
            <a className="dashboard-link-card" href="/dashboard/audit">
              <span><strong>Audit logs</strong><small>Review staff, customer, device and payment actions</small></span>
              <span aria-hidden="true">→</span>
            </a>
          ) : null}
        </div>
        <div className="dashboard-link-grid">
          {canReadAgreements ? <section className="records-panel">
            <h2>Upcoming instalments</h2>
            {upcoming.length === 0 ? (
              <p className="empty-state">No scheduled instalments are due in the next seven days.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Due</th><th>Customer / agreement</th><th>Amount</th></tr></thead>
                  <tbody>
                    {upcoming.map((instalment) => (
                      <tr key={instalment.id}>
                        <td>{instalment.dueAt.toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi" })}</td>
                        <td>{instalment.agreement.customer.fullName}<small>{instalment.agreement.agreementNumber}</small></td>
                        <td>KES {formatKesCents(instalment.outstandingCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section> : null}
          {canReadPayments ? <section className="records-panel">
            <h2>Recent payments</h2>
            {recentPayments.length === 0 ? (
              <p className="empty-state">No payments have been recorded.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Time</th><th>Customer / agreement</th><th>Amount</th><th>Status</th></tr></thead>
                  <tbody>
                    {recentPayments.map((payment) => (
                      <tr key={payment.id}>
                        <td>{payment.createdAt.toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi" })}</td>
                        <td>{payment.agreement.customer.fullName}<small>{payment.agreement.agreementNumber}</small></td>
                        <td>{payment.currency} {payment.amount.toFixed(2)}</td>
                        <td>{payment.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section> : null}
        </div>
      </section>
    </main>
  );
}
