import { notFound } from "next/navigation";
import PrintReceiptButton from "@/components/PrintReceiptButton";
import { requireBusinessPageContext } from "@/lib/page-auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type ReceiptPageProps = {
  params: Promise<{ paymentId: string }>;
};

export default async function PaymentReceiptPage({
  params,
}: ReceiptPageProps) {
  const context = await requireBusinessPageContext("payments.read");
  const { paymentId } = await params;
  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, businessId: context.businessId },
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
          originalPrice: true,
          deposit: true,
          financedAmount: true,
          customer: { select: { fullName: true, reference: true } },
          device: { select: { manufacturer: true, model: true } },
        },
      },
      business: { select: { name: true, phone: true } },
    },
  });

  if (
    !payment ||
    payment.status !== "CONFIRMED" ||
    payment.confirmedAt === null
  ) {
    notFound();
  }

  return (
    <main className="receipt-page">
      <header className="receipt-header">
        <a className="brand" href="/dashboard">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span>FonLock</span>
        </a>
        <PrintReceiptButton />
      </header>
      <article className="receipt-card">
        <p className="eyebrow">PAYMENT RECEIPT</p>
        <h1>Payment confirmed</h1>
        <p className="receipt-business">{payment.business.name}</p>
        {payment.business.phone ? <p>{payment.business.phone}</p> : null}
        <dl className="receipt-details">
          <div><dt>Amount received</dt><dd>{payment.currency} {payment.amount.toFixed(2)}</dd></div>
          <div><dt>Customer</dt><dd>{payment.agreement.customer.fullName} · {payment.agreement.customer.reference}</dd></div>
          <div><dt>Agreement</dt><dd>{payment.agreement.agreementNumber}</dd></div>
          <div><dt>Device</dt><dd>{payment.agreement.device.manufacturer} {payment.agreement.device.model}</dd></div>
          <div><dt>Original device price</dt><dd>KES {payment.agreement.originalPrice.toFixed(2)}</dd></div>
          <div><dt>Agreement deposit</dt><dd>KES {payment.agreement.deposit.toFixed(2)}</dd></div>
          <div><dt>Amount financed</dt><dd>KES {payment.agreement.financedAmount.toFixed(2)}</dd></div>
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
