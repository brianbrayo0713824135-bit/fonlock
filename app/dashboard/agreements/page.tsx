import AgreementManager, {
  type AgreementDeviceOption,
  type AgreementRow,
} from "@/components/AgreementManager";
import type { CustomerOption } from "@/components/DeviceManager";
import LogoutButton from "@/components/LogoutButton";
import { requireBusinessPageContext } from "@/lib/page-auth";
import { hasBusinessPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export default async function AgreementsPage() {
  const context = await requireBusinessPageContext("agreements.read");
  const [customerRecords, deviceRecords, agreementRecords, business] =
    await Promise.all([
      prisma.customer.findMany({
        where: { businessId: context.businessId },
        orderBy: [{ fullName: "asc" }, { id: "asc" }],
        take: 200,
        select: { id: true, fullName: true, reference: true },
      }),
      prisma.device.findMany({
        where: { businessId: context.businessId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 200,
        select: { id: true, customerId: true, manufacturer: true, model: true },
      }),
      prisma.financingAgreement.findMany({
        where: { businessId: context.businessId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 100,
        select: {
          id: true,
          agreementNumber: true,
          originalPrice: true,
          deposit: true,
          financedAmount: true,
          instalmentAmount: true,
          frequency: true,
          gracePeriodDays: true,
          startsAt: true,
          status: true,
          customerAcceptedAt: true,
          customer: { select: { fullName: true, reference: true } },
          device: { select: { manufacturer: true, model: true } },
          _count: { select: { instalments: true, payments: true } },
        },
      }),
      prisma.business.findUnique({
        where: { id: context.businessId },
        select: { name: true },
      }),
    ]);

  const customers: CustomerOption[] = customerRecords;
  const devices: AgreementDeviceOption[] = deviceRecords;
  const agreements: AgreementRow[] = agreementRecords.map((agreement) => ({
    ...agreement,
    originalPrice: agreement.originalPrice.toFixed(2),
    deposit: agreement.deposit.toFixed(2),
    financedAmount: agreement.financedAmount.toFixed(2),
    instalmentAmount: agreement.instalmentAmount.toFixed(2),
    startsAt: agreement.startsAt.toISOString(),
    customerAcceptedAt: agreement.customerAcceptedAt?.toISOString() ?? null,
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
        <p className="eyebrow">BUSINESS MANAGEMENT</p>
        <h1 className="dashboard-title">Financing agreements</h1>
        <p className="dashboard-subtitle">
          Share draft terms for explicit customer acceptance. Device codes are one-time and enable reporting only; they do not enable restrictions.
        </p>
        <AgreementManager
          agreements={agreements}
          canManageAgreements={hasBusinessPermission(
            context.role,
            context.permissions,
            "agreements.write",
          )}
          canManageDevices={hasBusinessPermission(
            context.role,
            context.permissions,
            "devices.write",
          )}
          customers={customers}
          devices={devices}
        />
      </section>
    </main>
  );
}
