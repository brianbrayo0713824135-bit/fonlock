import Link from "next/link";
import LogoutButton from "@/components/LogoutButton";
import { requireBusinessPageContext } from "@/lib/page-auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export default async function PaymentsPage() {
  const context = await requireBusinessPageContext("payments.read");
  const [records, business] = await Promise.all([
    prisma.payment.findMany({
      where: { businessId: context.businessId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
      select: {
        id: true,
        amount: true,
        currency: true,
        status: true,
        providerReference: true,
        payerPhone: true,
        createdAt: true,
        confirmedAt: true,
        agreement: {
          select: {
            agreementNumber: true,
            customer: { select: { fullName: true } },
          },
        },
      },
    }),
    prisma.business.findUnique({
      where: { id: context.businessId },
      select: { name: true },
    }),
  ]);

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
        <h1 className="dashboard-title">Payments</h1>
        <p className="dashboard-subtitle">
          Provider status is shown for reconciliation. Pending requests are not confirmed payments.
        </p>
        {records.length === 0 ? (
          <p className="empty-state">No payments have been recorded.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Created</th>
                  <th>Customer / agreement</th>
                  <th>Amount</th>
                  <th>Phone</th>
                  <th>Provider receipt</th>
                  <th>Status</th>
                  <th>Receipt</th>
                </tr>
              </thead>
              <tbody>
                {records.map((payment) => (
                  <tr key={payment.id}>
                    <td>
                      {payment.createdAt.toLocaleString("en-KE", {
                        timeZone: "Africa/Nairobi",
                      })}
                    </td>
                    <td>
                      {payment.agreement.customer.fullName}
                      <small>{payment.agreement.agreementNumber}</small>
                    </td>
                    <td>{payment.currency} {payment.amount.toFixed(2)}</td>
                    <td>{payment.payerPhone ?? "—"}</td>
                    <td>{payment.providerReference ?? "—"}</td>
                    <td>{payment.status}</td>
                    <td>
                      {payment.status === "CONFIRMED" && payment.confirmedAt ? (
                        <Link href={`/dashboard/payments/${payment.id}/receipt`}>
                          View / save
                        </Link>
                      ) : (
                        "Available after confirmation"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
