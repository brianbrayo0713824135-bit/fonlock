import ActivationManager, { type ActivationAgreement } from "@/components/ActivationManager";
import LogoutButton from "@/components/LogoutButton";
import { requireBusinessPageContext } from "@/lib/page-auth";
import { hasBusinessPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export default async function ActivationsPage() {
  const context = await requireBusinessPageContext("devices.read");
  const [business, records] = await Promise.all([
    prisma.business.findUnique({
      where: { id: context.businessId },
      select: { name: true },
    }),
    prisma.financingAgreement.findMany({
      where: {
        businessId: context.businessId,
        status: { in: ["DRAFT", "ACTIVE"] },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
      select: {
        id: true,
        agreementNumber: true,
        status: true,
        customerAcceptedAt: true,
        customer: { select: { fullName: true, reference: true } },
        device: { select: { manufacturer: true, model: true } },
      },
    }),
  ]);
  const agreements: ActivationAgreement[] = records.map((record) => ({
    ...record,
    customerAcceptedAt: record.customerAcceptedAt?.toISOString() ?? null,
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
        <p className="eyebrow">DEVICE ACTIVATION</p>
        <h1 className="dashboard-title">One-time activation codes</h1>
        <p className="dashboard-subtitle">
          Codes are bound to a customer-accepted active agreement, expire after 30 minutes, and may be used once.
        </p>
        <ActivationManager
          agreements={agreements}
          canManage={hasBusinessPermission(context.role, context.permissions, "devices.write")}
        />
      </section>
    </main>
  );
}
