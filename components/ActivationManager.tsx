"use client";

import { useEffect, useState } from "react";

export type ActivationAgreement = {
  id: string;
  agreementNumber: string;
  status: string;
  customer: { fullName: string; reference: string };
  device: { manufacturer: string; model: string };
};

type ActivationCode = {
  id: string;
  status: "ACTIVE" | "USED" | "EXPIRED" | "REVOKED";
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
};

export default function ActivationManager({
  agreements,
  canManage,
}: {
  agreements: ActivationAgreement[];
  canManage: boolean;
}) {
  const [agreementId, setAgreementId] = useState(agreements[0]?.id ?? "");
  const [codes, setCodes] = useState<ActivationCode[]>([]);
  const [newCode, setNewCode] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadHistory(id: string) {
    if (!id) {
      setCodes([]);
      return;
    }
    const response = await fetch(`/api/business/agreements/${id}/activation-code`, { cache: "no-store" });
    const body = (await response.json().catch(() => ({}))) as { codes?: ActivationCode[]; error?: string };
    if (!response.ok) {
      setError(body.error ?? `Activation history could not be loaded (HTTP ${response.status}).`);
      setCodes([]);
      return;
    }
    setCodes(body.codes ?? []);
  }

  useEffect(() => {
    void loadHistory(agreementId);
  }, [agreementId]);

  async function generate() {
    setBusy(true);
    setError("");
    setNewCode("");
    try {
      const response = await fetch(`/api/business/agreements/${agreementId}/activation-code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const body = (await response.json().catch(() => ({}))) as { code?: string; expiresAt?: string; error?: string };
      if (!response.ok || !body.code || !body.expiresAt) {
        throw new Error(body.error ?? `Activation code could not be created (HTTP ${response.status}).`);
      }
      setNewCode(body.code);
      setExpiresAt(body.expiresAt);
      await loadHistory(agreementId);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Activation code could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/business/agreements/${agreementId}/activation-code`, { method: "DELETE" });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Codes could not be revoked.");
      await loadHistory(agreementId);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Codes could not be revoked.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="manager-layout">
      <section className="manager-form">
        <h2>Create activation code</h2>
        {!canManage ? (
          <p className="empty-note">You do not have permission to create or revoke device activation codes.</p>
        ) : agreements.length === 0 ? (
          <p className="empty-note">
            A customer-accepted active agreement is required before generating an activation code.{" "}
            <a href="/dashboard/agreements">Create or share an agreement</a>.
          </p>
        ) : (
          <>
            <label className="form-field">
              <span>Customer and agreement</span>
              <select value={agreementId} onChange={(event) => setAgreementId(event.target.value)}>
                {agreements.map((agreement) => (
                  <option key={agreement.id} value={agreement.id}>
                    {agreement.customer.fullName} — {agreement.agreementNumber}
                  </option>
                ))}
              </select>
            </label>
            <p className="empty-note">
              {agreements.find((agreement) => agreement.id === agreementId)?.device.manufacturer}{" "}
              {agreements.find((agreement) => agreement.id === agreementId)?.device.model}
            </p>
            <button className="button-primary" type="button" disabled={busy} onClick={() => void generate()}>
              {busy ? "Working…" : "Generate one-time code"}
            </button>
            <button className="button-secondary" type="button" disabled={busy} onClick={() => void revoke()}>
              Revoke active codes
            </button>
            {newCode ? (
              <div className="activation-code-result">
                <label className="form-field">
                  <span>Activation code</span>
                  <input readOnly value={newCode} />
                </label>
                <button
                  className="button-secondary"
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(newCode)}
                >
                  Copy code
                </button>
                <small>Expires {expiresAt ? new Date(expiresAt).toLocaleString("en-KE") : ""}. Share privately.</small>
              </div>
            ) : null}
          </>
        )}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </section>

      <section className="records-panel">
        <h2>Activation history</h2>
        {codes.length === 0 ? (
          <p className="empty-state">No activation codes have been issued for this agreement.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Status</th><th>Created</th><th>Expires</th><th>Used</th></tr></thead>
              <tbody>
                {codes.map((code) => (
                  <tr key={code.id}>
                    <td>{code.status}</td>
                    <td>{new Date(code.createdAt).toLocaleString("en-KE")}</td>
                    <td>{new Date(code.expiresAt).toLocaleString("en-KE")}</td>
                    <td>{code.usedAt ? new Date(code.usedAt).toLocaleString("en-KE") : "—"}</td>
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
