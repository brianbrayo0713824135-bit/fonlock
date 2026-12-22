import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PrintReceiptButton from "@/components/PrintReceiptButton";
import {
  hashAgreementInvitationToken,
  isAgreementInvitationToken,
} from "@/lib/agreement-invitation";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const metadata: Metadata = { referrer: "no-referrer" };

type ReceiptPageProps = {
  params: Promise<{ token: string; paymentId: string }>;
};

export default async function CustomerPaymentReceiptPage({
  params,
}: ReceiptPageProps) {
  const { token, paymentId } = await params;
  if (!isAgreementInvitationToken(token)) {
    notFound();
  }

  const invitation = await prisma.agreementInvitation.findUnique({
    where: { tokenHash: hashAgreementInvitationToken(token) },
    select: {
      businessId: true,
      expiresAt: true,
      revokedAt: true,
      agreement: {
        select: {
          id: true,
          agreementNumber: true,
          originalPrice: true,
          deposit: true,
          financedAmount: true,
          customer: { select: { fullName: true, reference: true } },
          device: { select: { manufacturer: true, model: true } },
          business: { select: { name: true, phone: true } },
        },
      },
    },
  });

  if (
    !invitation ||
    invitation.revokedAt !== null ||
    invitation.expiresAt <= new Date()
  ) {
    notFound();
  }

  const payment = await prisma.payment.findFirst({
    where: {
      id: paymentId,
      businessId: invitation.businessId,
      agreementId: invitation.agreement.id,
      status: "CONFIRMED",
      confirmedAt: { not: null },
    },
    select: {
      id: true,
      amount: true,
      currency: true,
      providerReference: true,
      payerPhone: true,
      confirmedAt: true,
    },
  });
  if (!payment || !payment.confirmedAt) {
    notFound();
  }

  const agreement = invitation.agreement;
  return (
    <main className="receipt-page">
      <header className="receipt-header">
        <a className="brand" href="/">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span>FonLock</span>
        </a>
        <PrintReceiptButton />
      </header>
      <article className="receipt-card">
        <p className="eyebrow">PAYMENT RECEIPT</p>
        <h1>Payment confirmed</h1>
        <p className="receipt-business">{agreement.business.name}</p>
        {agreement.business.phone ? <p>{agreement.business.phone}</p> : null}
        <dl className="receipt-details">
          <div><dt>Amount received</dt><dd>{payment.currency} {payment.amount.toFixed(2)}</dd></div>
          <div><dt>Customer</dt><dd>{agreement.customer.fullName} · {agreement.customer.reference}</dd></div>
          <div><dt>Agreement</dt><dd>{agreement.agreementNumber}</dd></div>
          <div><dt>Device</dt><dd>{agreement.device.manufacturer} {agreement.device.model}</dd></div>
          <div><dt>Original device price</dt><dd>KES {agreement.originalPrice.toFixed(2)}</dd></div>
          <div><dt>Agreement deposit</dt><dd>KES {agreement.deposit.toFixed(2)}</dd></div>
          <div><dt>Amount financed</dt><dd>KES {agreement.financedAmount.toFixed(2)}</dd></div>
          <div><dt>Payment date</dt><dd>{payment.confirmedAt.toLocaleString("en-KE", { timeZone: "Africa/Nairobi" })}</dd></div>
          <div><dt>Payer phone</dt><dd>{payment.payerPhone ?? "Not recorded"}</dd></div>
          <div><dt>Provider receipt</dt><dd>{payment.providerReference ?? "Not supplied"}</dd></div>
          <div><dt>FonLock payment record</dt><dd>{payment.id}</dd></div>
        </dl>
        <p className="receipt-note">
          This receipt records a confirmed payment. The provider receipt number,
          when present, is shown separately from the FonLock payment record.
        </p>
      </article>
    </main>
  );
}
