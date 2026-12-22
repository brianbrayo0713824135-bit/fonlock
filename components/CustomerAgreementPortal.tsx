"use client";

import { useEffect, useState } from "react";

type PortalData = {
  invitation: { expiresAt: string; acceptedAt: string | null };
  agreement: {
    id: string;
    agreementNumber: string;
    originalPrice: string;
    deposit: string;
    financedAmount: string;
    instalmentAmount: string;
    balance: {
      paid: string;
      outstanding: string;
      waived: string;
      progressPercent: number;
    };
    nextInstalment: {
      sequence: number;
      amount: string;
      paidAmount: string;
      remainingAmount: string;
      dueAt: string;
      status: string;
    } | null;
    frequency: string;
    gracePeriodDays: number;
    startsAt: string;
    endsAt: string | null;
    status: string;
    acceptedAt: string | null;
    consentVersion: string | null;
    customerName: string;
    businessName: string;
    businessPhone: string | null;
    device: { manufacturer: string; model: string };
    instalments: Array<{
      sequence: number;
      amount: string;
      paidAmount: string;
      dueAt: string;
      status: string;
    }>;
    payments: Array<{
      id: string;
      amount: string;
      status: string;
      receipt: string | null;
      createdAt: string;
      confirmedAt: string | null;
    }>;
  };
  consent: { version: string; text: string };
};

export default function CustomerAgreementPortal({ token }: { token: string }) {
  const [data, setData] = useState<PortalData | null>(null);
  const [error, setError] = useState("");
  const [consentChecked, setConsentChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [paymentPhone, setPaymentPhone] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMessage, setPaymentMessage] = useState("");
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [paymentRequestKey, setPaymentRequestKey] = useState<string | null>(null);

  async function loadAgreement() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        `/api/customer/agreements/${encodeURIComponent(token)}`,
        { cache: "no-store" },
      );
      const result = (await response.json()) as PortalData | { error?: string };
      if (!response.ok) {
        setError("error" in result ? result.error ?? "Agreement link is unavailable." : "Agreement link is unavailable.");
        setData(null);
        return;
      }
      setData(result as PortalData);
    } catch {
      setError("Could not reach FonLock. Check your connection and try again.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAgreement();
  }, [token]);

  async function acceptAgreement() {
    if (!data || !consentChecked) {
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(
        `/api/customer/agreements/${encodeURIComponent(token)}/accept`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            consent: true,
            consentVersion: data.consent.version,
          }),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(result.error ?? "Agreement could not be accepted.");
        return;
      }
      setConsentChecked(false);
      await loadAgreement();
    } catch {
      setError("Could not reach FonLock. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function requestPayment() {
    if (!data || !paymentPhone || !paymentAmount) {
      return;
    }
    const requestKey = paymentRequestKey ?? crypto.randomUUID();
    setPaymentRequestKey(requestKey);
    setPaymentSubmitting(true);
    setPaymentMessage("");
    try {
      const response = await fetch(
        `/api/business/agreements/${data.agreement.id}/payments/mpesa`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": requestKey,
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            phone: paymentPhone,
            amount: paymentAmount,
          }),
        },
      );
      const result = (await response.json()) as {
        paymentId?: string;
        status?: string;
        message?: string;
        error?: string;
      };
      if (!response.ok) {
        setPaymentMessage(result.error ?? "Payment request could not be created.");
        if (response.status !== 500) {
          setPaymentRequestKey(null);
        }
        return;
      }
      setPaymentMessage(
        result.status === "PENDING"
          ? "M-Pesa prompt requested. This is not proof of payment; wait for confirmation and check payment history."
          : `Payment status: ${result.status ?? "unknown"}.`,
      );
      setPaymentRequestKey(null);
      setPaymentAmount("");
      await loadAgreement();
    } catch {
      setPaymentMessage("Could not confirm the request outcome. Retry only with the same request key.");
    } finally {
      setPaymentSubmitting(false);
    }
  }

  return (
    <main className="auth-shell portal-shell">
      <a className="brand auth-brand" href="/">
        <span className="brand-mark" aria-hidden="true">F</span>
        <span>FonLock</span>
      </a>
      <section className="auth-card portal-card" aria-labelledby="portal-title">
        <p className="eyebrow">CUSTOMER AGREEMENT</p>
        <h1 className="auth-title" id="portal-title">
          {data?.agreement.status === "DRAFT"
            ? "Review your financing"
            : "Your financing account"}
        </h1>
        {loading ? <p className="auth-description">Loading agreement…</p> : null}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        {data ? (
          <>
            <p className="auth-description">
              {data.agreement.businessName} · Agreement {data.agreement.agreementNumber}
            </p>
            <dl className="portal-summary">
              <div><dt>Customer</dt><dd>{data.agreement.customerName}</dd></div>
              <div><dt>Device</dt><dd>{data.agreement.device.manufacturer} {data.agreement.device.model}</dd></div>
              <div><dt>Original price</dt><dd>KES {data.agreement.originalPrice}</dd></div>
              <div><dt>Deposit</dt><dd>KES {data.agreement.deposit}</dd></div>
              <div><dt>Amount financed</dt><dd>KES {data.agreement.financedAmount}</dd></div>
              <div><dt>Paid toward financing</dt><dd>KES {data.agreement.balance.paid}</dd></div>
              <div><dt>Outstanding balance</dt><dd>KES {data.agreement.balance.outstanding}</dd></div>
              <div><dt>Instalment</dt><dd>KES {data.agreement.instalmentAmount} / {data.agreement.frequency.toLowerCase()}</dd></div>
              <div><dt>Grace period</dt><dd>{data.agreement.gracePeriodDays} days</dd></div>
            </dl>
            <p className="portal-accepted">
              Repayment progress: <strong>{data.agreement.balance.progressPercent}%</strong>
              {data.agreement.balance.waived !== "0.00"
                ? ` · KES ${data.agreement.balance.waived} waived`
                : ""}
            </p>
            {data.agreement.nextInstalment ? (
              <p className="portal-accepted">
                Next outstanding instalment:{" "}
                <strong>
                  KES {data.agreement.nextInstalment.remainingAmount}
                </strong>{" "}
                due{" "}
                {new Date(data.agreement.nextInstalment.dueAt).toLocaleDateString("en-KE")}
                {" · "}
                {data.agreement.nextInstalment.status}
              </p>
            ) : (
              <p className="portal-accepted">
                No instalment balance is currently outstanding.
              </p>
            )}
            <h2 className="portal-section-title">Instalment schedule</h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>#</th><th>Due</th><th>Amount</th><th>Paid</th><th>Status</th></tr></thead>
                <tbody>
                  {data.agreement.instalments.map((instalment) => (
                    <tr key={instalment.sequence}>
                      <td>{instalment.sequence}</td>
                      <td>{new Date(instalment.dueAt).toLocaleDateString("en-KE")}</td>
                      <td>KES {instalment.amount}</td>
                      <td>KES {instalment.paidAmount}</td>
                      <td>{instalment.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h2 className="portal-section-title">Recent payments</h2>
            {data.agreement.payments.length === 0 ? (
              <p className="empty-state">No payments have been recorded for this agreement.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Date</th><th>Amount</th><th>Status</th><th>Receipt</th></tr></thead>
                  <tbody>
                    {data.agreement.payments.map((payment) => (
                      <tr key={payment.id}>
                        <td>{new Date(payment.createdAt).toLocaleDateString("en-KE")}</td>
                        <td>KES {payment.amount}</td>
                        <td>{payment.status}</td>
                        <td>
                          {payment.status === "CONFIRMED" && payment.confirmedAt ? (
                            <a
                              href={`/portal/${encodeURIComponent(token)}/receipt/${payment.id}`}
                            >
                              Save receipt
                            </a>
                          ) : (
                            payment.receipt ?? "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {data.agreement.status === "DRAFT" ? (
              <div className="portal-consent">
                <p>{data.consent.text}</p>
                <label className="consent-checkbox">
                  <input
                    checked={consentChecked}
                    onChange={(event) => setConsentChecked(event.target.checked)}
                    type="checkbox"
                  />
                  <span>I agree to the financing terms shown above.</span>
                </label>
                <button
                  className="button-primary form-submit"
                  disabled={!consentChecked || submitting}
                  onClick={acceptAgreement}
                  type="button"
                >
                  {submitting ? "Recording acceptance…" : "Accept agreement"}
                </button>
              </div>
            ) : (
              <p className="portal-accepted">
                Agreement status: <strong>{data.agreement.status}</strong>
                {data.agreement.acceptedAt
                  ? ` · Accepted ${new Date(data.agreement.acceptedAt).toLocaleString("en-KE")}`
                  : ""}
              </p>
            )}
            {data.agreement.status === "ACTIVE" &&
            data.agreement.balance.outstanding !== "0.00" ? (
              <section className="portal-consent" aria-labelledby="portal-payment-title">
                <h2 className="portal-section-title" id="portal-payment-title">Make a payment</h2>
                <p>
                  Request an M-Pesa prompt for a whole-KES amount. The payment remains pending until Daraja confirms it.
                </p>
                <label className="form-field">
                  <span>M-Pesa phone number</span>
                  <input
                    autoComplete="tel"
                    maxLength={13}
                    onChange={(event) => setPaymentPhone(event.target.value)}
                    pattern="\\+254[17]\\d{8}"
                    placeholder="+254712345678"
                    required
                    type="tel"
                    value={paymentPhone}
                  />
                </label>
                <label className="form-field">
                  <span>Amount (whole KES)</span>
                  <input
                    inputMode="numeric"
                    maxLength={10}
                    onChange={(event) => setPaymentAmount(event.target.value)}
                    pattern="[1-9]\\d{0,9}"
                    placeholder="2000"
                    required
                    value={paymentAmount}
                  />
                </label>
                {paymentMessage ? (
                  <p className="portal-payment-message" role="status">{paymentMessage}</p>
                ) : null}
                <button
                  className="button-primary form-submit"
                  disabled={
                    paymentSubmitting ||
                    !/^\+254[17]\d{8}$/.test(paymentPhone) ||
                    !/^[1-9]\d{0,9}$/.test(paymentAmount)
                  }
                  onClick={() => void requestPayment()}
                  type="button"
                >
                  {paymentSubmitting ? "Requesting…" : "Request M-Pesa prompt"}
                </button>
              </section>
            ) : data.agreement.status === "ACTIVE" ? (
              <p className="portal-accepted">
                No outstanding balance is available for a new payment request.
              </p>
            ) : null}
            {data.agreement.businessPhone ? (
              <p className="portal-safety">
                Questions about this agreement? Contact {data.agreement.businessName} at{" "}
                {data.agreement.businessPhone}.
              </p>
            ) : null}
            <p className="portal-safety">
              This page displays financing information only. FonLock does not lock your phone,
              disable emergency access, or enroll your device through this agreement.
            </p>
          </>
        ) : null}
      </section>
    </main>
  );
}
