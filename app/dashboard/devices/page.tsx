import DeviceManager, {
  type CustomerOption,
  type DeviceRow,
} from "@/components/DeviceManager";
import LogoutButton from "@/components/LogoutButton";
import { requireBusinessPageContext } from "@/lib/page-auth";
import { hasBusinessPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export default async function DevicesPage() {
  const context = await requireBusinessPageContext("devices.read");
  const [customerRecords, deviceRecords, business] = await Promise.all([
    prisma.customer.findMany({
      where: { businessId: context.businessId },
      orderBy: [{ fullName: "asc" }, { id: "asc" }],
      take: 200,
      select: { id: true, fullName: true, reference: true },
    }),
    prisma.device.findMany({
      where: { businessId: context.businessId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
      select: {
        id: true,
        manufacturer: true,
        model: true,
        androidVersion: true,
        serialNumber: true,
        imei: true,
        status: true,
        lastConnectedAt: true,
        createdAt: true,
        customer: { select: { fullName: true, reference: true } },
        agreements: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, agreementNumber: true, status: true },
        },
        deviceReports: {
          orderBy: { checkedAt: "desc" },
          take: 5,
          select: {
            manufacturer: true,
            model: true,
            androidVersion: true,
            androidApiLevel: true,
            appVersion: true,
            deviceOwnerReported: true,
            secureLockScreenReported: true,
            storageEncryptionStatusReported: true,
            networkConnectedReported: true,
            appCapabilities: true,
            deviceAdminActive: true,
            deviceAdminActivatedAt: true,
            deviceAdminPolicies: true,
            deviceAdminLastEvent: true,
            checkedAt: true,
          },
        },
      },
    }),
    prisma.business.findUnique({
      where: { id: context.businessId },
      select: { name: true },
    }),
  ]);
  const customers: CustomerOption[] = customerRecords;
  const devices: DeviceRow[] = deviceRecords.map((device) => ({
    ...device,
    lastConnectedAt: device.lastConnectedAt?.toISOString() ?? null,
    createdAt: device.createdAt.toISOString(),
    deviceReports: device.deviceReports.map((report) => ({
      ...report,
      deviceAdminActivatedAt: report.deviceAdminActivatedAt?.toISOString() ?? null,
      checkedAt: report.checkedAt.toISOString(),
    })),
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
        <h1 className="dashboard-title">Devices</h1>
        <p className="dashboard-subtitle">
          Device registration does not enrol or restrict a phone. Enrolled devices report status only.
        </p>
        <DeviceManager
          canManage={hasBusinessPermission(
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
