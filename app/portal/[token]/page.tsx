import type { Metadata } from "next";
import CustomerAgreementPortal from "@/components/CustomerAgreementPortal";

export const metadata: Metadata = {
  referrer: "no-referrer",
};

type PageProps = {
  params: Promise<{ token: string }>;
};

export default async function CustomerPortalPage({ params }: PageProps) {
  const { token } = await params;
  return <CustomerAgreementPortal token={token} />;
}
