"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { CustomerOption } from "@/components/DeviceManager";
import {
  formatKesCents,
  parseKesAmount,
  planInstalments,
  type InstalmentFrequency,
} from "@/lib/finance";

export type AgreementRow = {
  id: string;
  agreementNumber: string;
  originalPrice: string;
  deposit: string;
  financedAmount: string;
  instalmentAmount: string;
  frequency: string;
  gracePeriodDays: number;
  startsAt: string;
  status: string;
  customerAcceptedAt: string | null;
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
  canManageAgreements,
  canManageDevices,
}: {
  customers: CustomerOption[];
  devices: AgreementDeviceOption[];
  agreements: AgreementRow[];
  canManageAgreements: boolean;
  canManageDevices: boolean;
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
  const [frequency, setFrequency] = useState<InstalmentFrequency>("WEEKLY");
  const [gracePeriodDays, setGracePeriodDays] = useState("0");
  const [startsAt, setStartsAt] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [invitationLinks, setInvitationLinks] = useState<Record<string, string>>({});
  const [invitationErrors, setInvitationErrors] = useState<Record<string, string>>({});
  const [creatingInvitationId, setCreatingInvitationId] = useState<string | null>(null);
  const [activationCodes, setActivationCodes] = useState<
    Record<string, { code: string; expiresAt: string }>
  >({});
  const [activationErrors, setActivationErrors] = useState<Record<string, string>>({});
  const [creatingActivationCodeId, setCreatingActivationCodeId] = useState<string | null>(null);
  const [activationHistory, setActivationHistory] = useState<
    Record<string, Array<{ id: string; status: string; expiresAt: string; usedAt: string | null; createdAt: string }>>
  >({});

  useEffect(() => {
    if (!canManageDevices) return;
    void Promise.all(agreements.map(async (agreement) => {
      const response = await fetch(`/api/business/agreements/${agreement.id}/activation-code`, { cache: "no-store" });
      if (!response.ok) return [agreement.id, []] as const;
      const result = await response.json() as { codes?: Array<{ id: string; status: string; expiresAt: string; usedAt: string | null; createdAt: string }> };
      return [agreement.id, result.codes ?? []] as const;
    })).then((entries) => setActivationHistory(Object.fromEntries(entries)));
  }, [agreements, canManageDevices]);
  const schedulePreview = useMemo(() => {
    const priceCents = parseKesAmount(originalPrice);
    const depositCents = parseKesAmount(deposit);
    const instalmentCents = parseKesAmount(instalmentAmount);
    if (
      priceCents === null ||
      depositCents === null ||
      depositCents > priceCents ||
      instalmentCents === null ||
      instalmentCents <= 0n ||
      !/^\d{4}-\d{2}-\d{2}$/.test(startsAt)
    ) {
      return null;
    }

    const startDate = new Date(`${startsAt}T00:00:00.000Z`);
    if (
      Number.isNaN(startDate.getTime()) ||
      startDate.toISOString().slice(0, 10) !== startsAt
    ) {
      return null;
    }

    try {
      return {
        instalments: planInstalments(
          priceCents - depositCents,
          instalmentCents,
          frequency,
          startDate,
        ),
        error: null,
      };
    } catch (previewError) {
      if (previewError instanceof RangeError) {
        return { instalments: [], error: previewError.message };
      }
      throw previewError;
    }
  }, [deposit, frequency, instalmentAmount, originalPrice, startsAt]);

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
          gracePeriodDays: Number(gracePeriodDays),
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
      setGracePeriodDays("0");
      setStartsAt("");
      router.refresh();
    } catch {
      setError("Could not reach FonLock. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function createInvitation(agreementId: string) {
    setInvitationErrors((current) => ({ ...current, [agreementId]: "" }));
    setCreatingInvitationId(agreementId);
    try {
      const response = await fetch(
        `/api/business/agreements/${agreementId}/invitation`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      const result = (await response.json()) as {
        url?: string;
        error?: string;
      };
      const url = result.url;
      if (!response.ok || !url) {
        setInvitationErrors((current) => ({
          ...current,
          [agreementId]: result.error ?? "Acceptance link could not be created.",
        }));
        return;
      }
      setInvitationLinks((current) => ({
        ...current,
        [agreementId]: url,
      }));
    } catch {
      setInvitationErrors((current) => ({
        ...current,
        [agreementId]: "Could not reach FonLock. Try again.",
      }));
    } finally {
      setCreatingInvitationId(null);
    }
  }

  async function createActivationCode(agreementId: string) {
    setActivationErrors((current) => ({ ...current, [agreementId]: "" }));
    setCreatingActivationCodeId(agreementId);
    try {
      const response = await fetch(
        `/api/business/agreements/${agreementId}/activation-code`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      const result = (await response.json()) as {
        code?: string;
        expiresAt?: string;
        error?: string;
      };
      const code = result.code;
      const expiresAt = result.expiresAt;
      if (!response.ok || !code || !expiresAt) {
        setActivationErrors((current) => ({
          ...current,
          [agreementId]: result.error ?? "Activation code could not be created.",
        }));
        return;
      }
      setActivationCodes((current) => ({
        ...current,
        [agreementId]: { code, expiresAt },
      }));
      setActivationHistory((current) => ({
        ...current,
        [agreementId]: [
          { id: "new", status: "ACTIVE", expiresAt, usedAt: null, createdAt: new Date().toISOString() },
          ...(current[agreementId] ?? []),
        ],
      }));
    } catch {
      setActivationErrors((current) => ({
        ...current,
        [agreementId]: "Could not reach FonLock. Try again.",
      }));
    } finally {
      setCreatingActivationCodeId(null);
    }
  }

  async function revokeActivationCodes(agreementId: string) {
    const response = await fetch(`/api/business/agreements/${agreementId}/activation-code`, { method: "DELETE" });
    if (!response.ok) return;
    setActivationHistory((current) => ({
      ...current,
      [agreementId]: (current[agreementId] ?? []).map((code) =>
        code.status === "ACTIVE" ? { ...code, status: "REVOKED" } : code,
      ),
    }));
  }

  return (
    <div className="manager-layout">
      {canManageAgreements ? (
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
                onChange={(event) =>
                  setFrequency(event.target.value as InstalmentFrequency)
                }
                value={frequency}
              >
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
              </select>
            </label>
            <label className="form-field">
              <span>Grace period (days)</span>
              <input
                max={365}
                min={0}
                onChange={(event) => setGracePeriodDays(event.target.value)}
                required
                type="number"
                value={gracePeriodDays}
              />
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
            {schedulePreview ? (
              <div className="form-footnote" aria-live="polite">
                {schedulePreview.error ? (
                  <p>{schedulePreview.error}</p>
                ) : schedulePreview.instalments.length === 0 ? (
                  <p>No instalments: the deposit covers the full original price.</p>
                ) : (
                  <>
                    <p>
                      Preview: {schedulePreview.instalments.length} instalments
                      totaling KES{" "}
                      {formatKesCents(
                        schedulePreview.instalments.reduce(
                          (total, instalment) =>
                            total + BigInt(instalment.amount.replace(".", "")),
                          0n,
                        ),
                      )}
                    </p>
                    <ol>
                      {schedulePreview.instalments.slice(0, 5).map((instalment) => (
                        <li key={instalment.sequence}>
                          {new Date(instalment.dueAt).toLocaleDateString("en-KE", {
                            timeZone: "UTC",
                          })}
                          {" — "}KES {instalment.amount}
                        </li>
                      ))}
                    </ol>
                    {schedulePreview.instalments.length > 5 ? (
                      <p>
                        Plus {schedulePreview.instalments.length - 5} more
                        instalments.
                      </p>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}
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
      ) : null}

      <section className="records-panel" aria-labelledby="agreement-list-title">
        <h2 id="agreement-list-title">Agreements</h2>
        {agreements.length === 0 ? (
          <p className="empty-state">No financing agreements have been created.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Agreement</th><th>Customer / device</th><th>Financed</th><th>Instalment</th><th>Schedule</th><th>Status</th><th>Customer acceptance</th></tr>
              </thead>
              <tbody>
                {agreements.map((agreement) => (
                  <tr key={agreement.id}>
                    <td><strong>{agreement.agreementNumber}</strong><small>From {new Date(agreement.startsAt).toLocaleDateString("en-KE")}</small></td>
                    <td>{agreement.customer.fullName}<small>{agreement.device.manufacturer} {agreement.device.model}</small></td>
                    <td>KES {agreement.financedAmount}</td>
                    <td>KES {agreement.instalmentAmount} / {agreement.frequency.toLowerCase()}</td>
                    <td>
                      {agreement._count.instalments} instalments
                      <small>{agreement.gracePeriodDays}-day grace period</small>
                    </td>
                    <td>{agreement.status}</td>
                    <td>
                      {agreement.status === "DRAFT" && canManageAgreements ? (
                        <div className="agreement-invitation-controls">
                          <button
                            className="button-secondary"
                            disabled={creatingInvitationId !== null}
                            onClick={() => void createInvitation(agreement.id)}
                            type="button"
                          >
                            {creatingInvitationId === agreement.id
                              ? "Creating link…"
                              : invitationLinks[agreement.id]
                                ? "Create new link"
                                : "Share for acceptance"}
                          </button>
                          {invitationLinks[agreement.id] ? (
                            <>
                              <input
                                aria-label={`Customer acceptance link for ${agreement.agreementNumber}`}
                                className="invitation-link-input"
                                readOnly
                                value={invitationLinks[agreement.id]}
                              />
                              <small>Anyone with this link can view and accept the agreement. It expires after 7 days.</small>
                            </>
                          ) : null}
                          {invitationErrors[agreement.id] ? (
                            <small className="form-error" role="alert">
                              {invitationErrors[agreement.id]}
                            </small>
                          ) : null}
                        </div>
                      ) : agreement.status === "ACTIVE" && agreement.customerAcceptedAt ? (
                        <div className="agreement-invitation-controls">
                          <small>Accepted {new Date(agreement.customerAcceptedAt).toLocaleString("en-KE")}</small>
                          {canManageAgreements ? <button
                            className="button-secondary"
                            disabled={creatingInvitationId !== null}
                            onClick={() => void createInvitation(agreement.id)}
                            type="button"
                          >
                            {creatingInvitationId === agreement.id
                              ? "Creating link…"
                              : invitationLinks[agreement.id]
                                ? "Create new portal link"
                                : "Share customer portal"}
                          </button> : null}
                          {canManageAgreements && invitationLinks[agreement.id] ? (
                            <>
                              <input
                                aria-label={`Customer portal link for ${agreement.agreementNumber}`}
                                className="invitation-link-input"
                                readOnly
                                value={invitationLinks[agreement.id]}
                              />
                              <small>Anyone with this link can view and request payments for 7 days. Share it privately.</small>
                            </>
                          ) : null}
                          {canManageAgreements && invitationErrors[agreement.id] ? (
                            <small className="form-error" role="alert">
                              {invitationErrors[agreement.id]}
                            </small>
                          ) : null}
                          {canManageDevices ? <button
                            className="button-secondary"
                            disabled={creatingActivationCodeId !== null}
                            onClick={() => void createActivationCode(agreement.id)}
                            type="button"
                          >
                            {creatingActivationCodeId === agreement.id
                              ? "Creating code…"
                              : activationCodes[agreement.id]
                                ? "Generate new code"
                                : "Generate device code"}
                          </button> : null}
                          {canManageDevices && activationCodes[agreement.id] ? (
                            <>
                              <input
                                aria-label={`Device activation code for ${agreement.agreementNumber}`}
                                className="invitation-link-input"
                                readOnly
                                value={activationCodes[agreement.id].code}
                              />
                              <small>
                                One-time code; expires {new Date(activationCodes[agreement.id].expiresAt).toLocaleString("en-KE")}. It only enables reporting, not device restrictions.
                              </small>
                              <button
                                className="text-button danger-button"
                                onClick={() => void revokeActivationCodes(agreement.id)}
                                type="button"
                              >
                                Revoke active codes
                              </button>
                            </>
                          ) : null}
                          {canManageDevices && activationHistory[agreement.id]?.length ? (
                            <small>
                              Activation history: {activationHistory[agreement.id].slice(0, 5).map((code) =>
                                `${code.status} (${new Date(code.createdAt).toLocaleDateString("en-KE")})`,
                              ).join(" • ")}
                            </small>
                          ) : null}
                          {canManageDevices && activationErrors[agreement.id] ? (
                            <small className="form-error" role="alert">
                              {activationErrors[agreement.id]}
                            </small>
                          ) : null}
                        </div>
                      ) : agreement.customerAcceptedAt ? (
                        <small>Accepted {new Date(agreement.customerAcceptedAt).toLocaleString("en-KE")}</small>
                      ) : (
                        <small>No customer consent recorded</small>
                      )}
                    </td>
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
