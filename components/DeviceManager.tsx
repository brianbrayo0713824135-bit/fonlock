"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export type CustomerOption = { id: string; fullName: string; reference: string };
export type DeviceRow = {
  id: string;
  manufacturer: string;
  model: string;
  androidVersion: string | null;
  serialNumber: string | null;
  imei: string | null;
  status: string;
  lastConnectedAt: string | null;
  createdAt: string;
  customer: { fullName: string; reference: string };
  agreements?: Array<{ id: string; agreementNumber: string; status: string }>;
  deviceReports: Array<{
    manufacturer: string | null;
    model: string | null;
    androidVersion: string | null;
    androidApiLevel: number | null;
    appVersion: string | null;
    deviceOwnerReported: boolean | null;
    secureLockScreenReported: boolean | null;
    storageEncryptionStatusReported: string | null;
    networkConnectedReported: boolean | null;
    appCapabilities: string[];
    deviceAdminActive: boolean | null;
    deviceAdminActivatedAt: string | null;
    deviceAdminPolicies: string[];
    deviceAdminLastEvent: string | null;
    checkedAt: string;
  }>;
};

type DeviceCommandRow = {
  id: string;
  type: "RESTRICT" | "RELEASE";
  status: string;
  reason: string | null;
  createdAt: string;
  expiresAt: string;
  result: {
    outcome: string;
    deviceOwnerReported: boolean | null;
    receivedAt: string;
  } | null;
};

export default function DeviceManager({
  customers,
  devices,
  canManage,
}: {
  customers: CustomerOption[];
  devices: DeviceRow[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const [manufacturer, setManufacturer] = useState("");
  const [model, setModel] = useState("");
  const [androidVersion, setAndroidVersion] = useState("");
  const [serialNumber, setSerialNumber] = useState("");
  const [imei, setImei] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [commandReasons, setCommandReasons] = useState<Record<string, string>>({});
  const [commandMessages, setCommandMessages] = useState<Record<string, string>>({});
  const [commandErrors, setCommandErrors] = useState<Record<string, string>>({});
  const [commandHistory, setCommandHistory] = useState<Record<string, DeviceCommandRow[]>>({});
  const [commandBusyId, setCommandBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!customerId && customers[0]?.id) {
      setCustomerId(customers[0].id);
    }
  }, [customerId, customers]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/business/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId,
          manufacturer,
          model,
          androidVersion,
          serialNumber,
          imei,
        }),
      });
      if (!response.ok) {
        const result = (await response.json().catch(() => ({}))) as { error?: string };
        setError(result.error ?? `Device could not be registered (HTTP ${response.status}).`);
        return;
      }
      setManufacturer("");
      setModel("");
      setAndroidVersion("");
      setSerialNumber("");
      setImei("");
      router.refresh();
    } catch {
      setError("Could not reach FonLock. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function loadCommandHistory(deviceId: string) {
    setCommandErrors((current) => ({ ...current, [deviceId]: "" }));
    try {
      const response = await fetch(`/api/business/devices/${deviceId}/commands`, {
        cache: "no-store",
      });
      const body = (await response.json().catch(() => ({}))) as {
        commands?: DeviceCommandRow[];
        error?: string;
      };
      if (!response.ok) {
        setCommandErrors((current) => ({
          ...current,
          [deviceId]: body.error ?? `Command history failed (HTTP ${response.status}).`,
        }));
        return;
      }
      setCommandHistory((current) => ({ ...current, [deviceId]: body.commands ?? [] }));
    } catch {
      setCommandErrors((current) => ({
        ...current,
        [deviceId]: "Could not reach FonLock. Try again.",
      }));
    }
  }

  async function sendDeviceCommand(
    device: DeviceRow,
    type: "RESTRICT" | "RELEASE",
  ) {
    const reason = (commandReasons[device.id] ?? "").trim();
    if (reason.length < 10) {
      setCommandErrors((current) => ({
        ...current,
        [device.id]: "Enter a reason of at least 10 characters.",
      }));
      return;
    }
    setCommandBusyId(device.id);
    setCommandErrors((current) => ({ ...current, [device.id]: "" }));
    setCommandMessages((current) => ({ ...current, [device.id]: "" }));
    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const response = await fetch(`/api/business/devices/${device.id}/commands`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          type,
          reason,
          agreementId: device.agreements?.[0]?.id ?? null,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        command?: { id: string; status: string };
      };
      if (!response.ok) {
        setCommandErrors((current) => ({
          ...current,
          [device.id]: body.error ?? `Command failed (HTTP ${response.status}).`,
        }));
        return;
      }
      setCommandReasons((current) => ({ ...current, [device.id]: "" }));
      setCommandMessages((current) => ({
        ...current,
        [device.id]: `${type} command queued. It takes effect only after the enrolled Device Owner app verifies and applies it.`,
      }));
      await loadCommandHistory(device.id);
      router.refresh();
    } catch {
      setCommandErrors((current) => ({
        ...current,
        [device.id]: "Could not reach FonLock. Try again.",
      }));
    } finally {
      setCommandBusyId(null);
    }
  }

  return (
    <div className="manager-layout">
      {canManage ? (
        <form className="manager-form" onSubmit={submit}>
        <h2>Register device</h2>
        {customers.length === 0 ? (
          <p className="empty-note">
            Add a customer before registering a device.{" "}
            <a href="/dashboard/customers">Manage customers</a>
          </p>
        ) : (
          <>
            <label className="form-field">
              <span>Customer</span>
              <select
                onChange={(event) => setCustomerId(event.target.value)}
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
              <span>Manufacturer</span>
              <input
                maxLength={80}
                onChange={(event) => setManufacturer(event.target.value)}
                required
                value={manufacturer}
              />
            </label>
            <label className="form-field">
              <span>Model</span>
              <input
                maxLength={120}
                onChange={(event) => setModel(event.target.value)}
                required
                value={model}
              />
            </label>
            <label className="form-field">
              <span>Android version <small>(optional)</small></span>
              <input
                maxLength={32}
                onChange={(event) => setAndroidVersion(event.target.value)}
                value={androidVersion}
              />
            </label>
            <label className="form-field">
              <span>Serial number <small>(only where available)</small></span>
              <input
                maxLength={128}
                onChange={(event) => setSerialNumber(event.target.value)}
                value={serialNumber}
              />
            </label>
            <label className="form-field">
              <span>IMEI <small>(optional, 14–17 digits)</small></span>
              <input
                inputMode="numeric"
                maxLength={17}
                onChange={(event) => setImei(event.target.value)}
                placeholder="35XXXXXXXXXXXXX"
                value={imei}
              />
            </label>
          </>
        )}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <button
          className="button-primary form-submit"
          disabled={submitting || customers.length === 0}
          type="submit"
        >
          {submitting ? "Saving..." : "Register device"}
        </button>
        </form>
      ) : null}

      <section className="records-panel" aria-labelledby="device-list-title">
        <h2 id="device-list-title">Devices</h2>
        {devices.length === 0 ? (
          <p className="empty-state">No devices have been registered.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Device</th><th>Customer</th><th>Android</th><th>Status</th><th>Last check-in</th><th>Reported diagnostics</th><th>Serial / IMEI</th>{canManage ? <th>Commands</th> : null}</tr>
              </thead>
              <tbody>
                {devices.map((device) => (
                  <tr key={device.id}>
                    <td><strong>{device.manufacturer} {device.model}</strong></td>
                    <td>{device.customer.fullName}<small>{device.customer.reference}</small></td>
                    <td>{device.androidVersion ?? "—"}</td>
                    <td>{device.status}</td>
                    <td>{device.lastConnectedAt ? new Date(device.lastConnectedAt).toLocaleString("en-KE") : "Never"}</td>
                    <td>
                      {device.deviceReports.length === 0 ? (
                        "No reports"
                      ) : (
                        <details>
                          <summary>
                            Recent reports ({device.deviceReports.length})
                          </summary>
                          {device.deviceReports.map((report, index) => (
                            <div key={`${report.checkedAt}-${index}`}>
                              <small>
                                {index === 0 ? "Latest" : "Earlier"} ·{" "}
                                {new Date(report.checkedAt).toLocaleString("en-KE")} ·
                                {" "}device-reported, not independently verified
                              </small>
                              <ul>
                                <li>
                                  Model: {report.manufacturer ?? "Unknown"}{" "}
                                  {report.model ?? ""}
                                </li>
                                <li>
                                  Android: {report.androidVersion ?? "Unknown"}
                                  {report.androidApiLevel !== null
                                    ? ` (API ${report.androidApiLevel})`
                                    : ""}
                                </li>
                                <li>App version: {report.appVersion ?? "Unknown"}</li>
                                <li>
                                  Device owner:{" "}
                                  {report.deviceOwnerReported === null
                                    ? "Not reported"
                                    : report.deviceOwnerReported
                                      ? "Reported yes"
                                      : "Reported no"}
                                </li>
                                <li>
                                  Secure screen lock:{" "}
                                  {report.secureLockScreenReported === null
                                    ? "Not reported"
                                    : report.secureLockScreenReported
                                      ? "Reported yes"
                                      : "Reported no"}
                                </li>
                                <li>
                                  Storage encryption:{" "}
                                  {report.storageEncryptionStatusReported ?? "Not reported"}
                                </li>
                                <li>
                                  Network:{" "}
                                  {report.networkConnectedReported === null
                                    ? "Not reported"
                                    : report.networkConnectedReported
                                      ? "Reported connected"
                                      : "Reported offline"}
                                </li>
                                <li>
                                  Device Administrator:{" "}
                                  {report.deviceAdminActive === null
                                    ? "Not reported"
                                    : report.deviceAdminActive
                                      ? "Active"
                                      : "Inactive"}
                                </li>
                                {report.deviceAdminActivatedAt ? (
                                  <li>Administrator activated: {new Date(report.deviceAdminActivatedAt).toLocaleString("en-KE")}</li>
                                ) : null}
                                {report.deviceAdminPolicies.length > 0 ? (
                                  <li>Permitted policies: {report.deviceAdminPolicies.join(", ")}</li>
                                ) : null}
                                {report.deviceAdminLastEvent ? (
                                  <li>Administrator event: {report.deviceAdminLastEvent}</li>
                                ) : null}
                                <li>
                                  App features:{" "}
                                  {report.appCapabilities.join(", ") || "Not reported"}
                                </li>
                              </ul>
                            </div>
                          ))}
                        </details>
                      )}
                    </td>
                    <td>
                      {device.serialNumber ?? "—"}
                      {device.imei ? <small>IMEI: {device.imei}</small> : null}
                    </td>
                    {canManage ? (
                      <td>
                        <details
                          onToggle={(event) => {
                            if ((event.currentTarget as HTMLDetailsElement).open && !commandHistory[device.id]) {
                              void loadCommandHistory(device.id);
                            }
                          }}
                        >
                          <summary>Manage</summary>
                          <div className="agreement-invitation-controls">
                            <input
                              aria-label={`Command reason for ${device.manufacturer} ${device.model}`}
                              maxLength={500}
                              onChange={(event) =>
                                setCommandReasons((current) => ({
                                  ...current,
                                  [device.id]: event.target.value,
                                }))
                              }
                              placeholder="Reason (10+ characters)"
                              value={commandReasons[device.id] ?? ""}
                            />
                            <button
                              className="button-secondary"
                              disabled={commandBusyId === device.id}
                              onClick={() => void sendDeviceCommand(device, "RESTRICT")}
                              type="button"
                            >
                              Queue RESTRICT
                            </button>
                            <button
                              className="button-secondary"
                              disabled={commandBusyId === device.id}
                              onClick={() => void sendDeviceCommand(device, "RELEASE")}
                              type="button"
                            >
                              Queue RELEASE
                            </button>
                            {commandMessages[device.id] ? (
                              <small>{commandMessages[device.id]}</small>
                            ) : null}
                            {commandErrors[device.id] ? (
                              <small className="form-error" role="alert">
                                {commandErrors[device.id]}
                              </small>
                            ) : null}
                            {commandHistory[device.id]?.length ? (
                              <ul>
                                {commandHistory[device.id].slice(0, 5).map((cmd) => (
                                  <li key={cmd.id}>
                                    <small>
                                      {cmd.type} · {cmd.status}
                                      {cmd.result
                                        ? ` (${cmd.result.outcome}, DO=${cmd.result.deviceOwnerReported === null ? "?" : cmd.result.deviceOwnerReported ? "yes" : "no"})`
                                        : ""}
                                    </small>
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </div>
                        </details>
                      </td>
                    ) : null}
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
