import LogoutButton from "@/components/LogoutButton";
import { requireBusinessPageContext } from "@/lib/page-auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function nairobiDate(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export default async function ReportsPage() {
  const context = await requireBusinessPageContext("reports.export");
  const business = await prisma.business.findUnique({
    where: { id: context.businessId },
    select: { name: true },
  });
  const today = nairobiDate(new Date());
  const monthStart = `${today.slice(0, 7)}-01`;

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
        <h1 className="dashboard-title">Reports</h1>
        <p className="dashboard-subtitle">
          Export this business&apos;s payment records by creation date in Nairobi
          time. The CSV includes customer and agreement names, but not phone
          numbers.
        </p>
        <form
          action="/api/business/reports/payments"
          className="manager-form"
          method="get"
        >
          <h2>Payment report</h2>
          <label className="form-field">
            <span>From (Nairobi date)</span>
            <input defaultValue={monthStart} name="from" required type="date" />
          </label>
          <label className="form-field">
            <span>To (Nairobi date)</span>
            <input defaultValue={today} name="to" required type="date" />
          </label>
          <p className="empty-note">
            Date ranges are limited to 366 days and exports to 5,000 payments.
          </p>
          <button className="button-primary" type="submit">
            Download payments CSV
          </button>
        </form>
      </section>
    </main>
  );
}
