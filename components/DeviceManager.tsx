"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export type CustomerOption = { id: string; fullName: string; reference: string };
export type DeviceRow = {
  id: string;
  manufacturer: string;
  model: string;
  androidVersion: string | null;
  serialNumber: string | null;
  status: string;
  lastConnectedAt: string | null;
  createdAt: string;
  customer: { fullName: string; reference: string };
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
    checkedAt: string;
  }>;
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
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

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
        }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "Device could not be registered.");
        return;
      }
      setManufacturer("");
      setModel("");
      setAndroidVersion("");
      setSerialNumber("");
      router.refresh();
    } catch {
      setError("Could not reach FonLock. Try again.");
    } finally {
      setSubmitting(false);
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
                <tr><th>Device</th><th>Customer</th><th>Android</th><th>Status</th><th>Last check-in</th><th>Reported diagnostics</th><th>Serial</th></tr>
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
                                  App features:{" "}
                                  {report.appCapabilities.join(", ") || "Not reported"}
                                </li>
                              </ul>
                            </div>
                          ))}
                        </details>
                      )}
                    </td>
                    <td>{device.serialNumber ?? "—"}</td>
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
