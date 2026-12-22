"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { CustomerOption } from "@/components/DeviceManager";

export type AgreementRow = {
  id: string;
  agreementNumber: string;
  originalPrice: string;
  deposit: string;
  financedAmount: string;
  instalmentAmount: string;
  frequency: string;
  startsAt: string;
  status: string;
  customer: { fullName: string; reference: string };
  device: { manufacturer: string; model: string };
  _count: { instalments: number; payments: number };
};

export type AgreementDeviceOption = {
  id: string;
  customerId: string;
  manufacturer: string;
  model: string;
};

export default function AgreementManager({
  customers,
  devices,
  agreements,
}: {
  customers: CustomerOption[];
  devices: AgreementDeviceOption[];
  agreements: AgreementRow[];
}) {
  const router = useRouter();
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const customerDevices = useMemo(
    () => devices.filter((device) => device.customerId === customerId),
    [customerId, devices],
  );
  const [deviceId, setDeviceId] = useState("");
  const [originalPrice, setOriginalPrice] = useState("");
  const [deposit, setDeposit] = useState("0.00");
  const [instalmentAmount, setInstalmentAmount] = useState("");
  const [frequency, setFrequency] = useState("WEEKLY");
  const [startsAt, setStartsAt] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/business/agreements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId,
          deviceId,
          originalPrice,
          deposit,
          instalmentAmount,
          frequency,
          startsAt,
        }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "Agreement could not be created.");
        return;
      }
      setOriginalPrice("");
      setDeposit("0.00");
      setInstalmentAmount("");
      setStartsAt("");
      router.refresh();
    } catch {
      setError("Could not reach FonLock. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="manager-layout">
      <form className="manager-form" onSubmit={submit}>
        <h2>Create draft agreement</h2>
        {customers.length === 0 || devices.length === 0 ? (
          <p className="empty-note">
            Register a customer and assign a device before creating an agreement.
          </p>
        ) : (
          <>
            <label className="form-field">
              <span>Customer</span>
              <select
                onChange={(event) => {
                  setCustomerId(event.target.value);
                  setDeviceId("");
                }}
                required
                value={customerId}
              >
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.fullName} · {customer.reference}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Assigned device</span>
              <select
                onChange={(event) => setDeviceId(event.target.value)}
                required
                value={deviceId}
              >
                <option value="">Select a device</option>
                {customerDevices.map((device) => (
                  <option key={device.id} value={device.id}>
                    {device.manufacturer} {device.model}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Original price (KES)</span>
              <input
                inputMode="decimal"
                onChange={(event) => setOriginalPrice(event.target.value)}
                pattern={/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.source}
                placeholder="25000.00"
                required
                value={originalPrice}
              />
            </label>
            <label className="form-field">
              <span>Deposit (KES)</span>
              <input
                inputMode="decimal"
                onChange={(event) => setDeposit(event.target.value)}
                pattern={/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.source}
                required
                value={deposit}
              />
            </label>
            <label className="form-field">
              <span>Instalment amount (KES)</span>
              <input
                inputMode="decimal"
                onChange={(event) => setInstalmentAmount(event.target.value)}
                pattern={/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.source}
                placeholder="2000.00"
                required
                value={instalmentAmount}
              />
            </label>
            <label className="form-field">
              <span>Frequency</span>
              <select
                onChange={(event) => setFrequency(event.target.value)}
                value={frequency}
              >
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
              </select>
            </label>
            <label className="form-field">
              <span>Agreement start date</span>
              <input
                onChange={(event) => setStartsAt(event.target.value)}
                required
                type="date"
                value={startsAt}
              />
            </label>
          </>
        )}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <p className="form-footnote">
          Drafts do not enrol or restrict devices. Customer acceptance is a separate step.
        </p>
        <button
          className="button-primary form-submit"
          disabled={submitting || customers.length === 0 || devices.length === 0}
          type="submit"
        >
          {submitting ? "Saving..." : "Create draft"}
        </button>
      </form>

      <section className="records-panel" aria-labelledby="agreement-list-title">
        <h2 id="agreement-list-title">Agreements</h2>
        {agreements.length === 0 ? (
          <p className="empty-state">No financing agreements have been created.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Agreement</th><th>Customer / device</th><th>Financed</th><th>Instalment</th><th>Schedule</th><th>Status</th></tr>
              </thead>
              <tbody>
                {agreements.map((agreement) => (
                  <tr key={agreement.id}>
                    <td><strong>{agreement.agreementNumber}</strong><small>From {new Date(agreement.startsAt).toLocaleDateString("en-KE")}</small></td>
                    <td>{agreement.customer.fullName}<small>{agreement.device.manufacturer} {agreement.device.model}</small></td>
                    <td>KES {agreement.financedAmount}</td>
                    <td>KES {agreement.instalmentAmount} / {agreement.frequency.toLowerCase()}</td>
                    <td>{agreement._count.instalments} instalments</td>
                    <td>{agreement.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
