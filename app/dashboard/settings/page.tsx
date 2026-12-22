import { notFound, redirect } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import BusinessSettingsForm from "@/components/BusinessSettingsForm";
import { requireBusinessPageContext } from "@/lib/page-auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export default async function BusinessSettingsPage() {
  const context = await requireBusinessPageContext();
  if (context.role !== "BUSINESS_ADMIN") {
    redirect("/dashboard");
  }

  const business = await prisma.business.findUnique({
    where: { id: context.businessId },
    select: {
      name: true,
      phone: true,
      registrationNumber: true,
    },
  });
  if (!business) {
    notFound();
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <a className="brand" href="/dashboard">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span>FonLock</span>
        </a>
        <div className="dashboard-user">
          <span>{business.name}</span>
          <LogoutButton />
        </div>
      </header>
      <section className="dashboard-content">
        <p className="eyebrow">BUSINESS ADMINISTRATION</p>
        <h1 className="dashboard-title">Business settings</h1>
        <p className="dashboard-subtitle">
          Update your organization&apos;s contact and registration details.
        </p>
        <BusinessSettingsForm
          initialName={business.name}
          initialPhone={business.phone ?? ""}
          initialRegistrationNumber={business.registrationNumber ?? ""}
        />
      </section>
    </main>
  );
}
