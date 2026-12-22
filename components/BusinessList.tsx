"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type BusinessRow = {
  id: string;
  name: string;
  phone: string | null;
  registrationNumber: string | null;
  status: "PENDING" | "ACTIVE" | "SUSPENDED";
  createdAt: string;
  _count: {
    customers: number;
    devices: number;
    agreements: number;
    payments: number;
  };
};

export default function BusinessList({
  businesses,
}: {
  businesses: BusinessRow[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  async function changeStatus(
    businessId: string,
    status: "ACTIVE" | "SUSPENDED",
  ) {
    setBusyId(businessId);
    setError("");
    try {
      const response = await fetch(
        `/api/admin/businesses/${businessId}/status`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        },
      );
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "Business status could not be updated.");
        return;
      }
      router.refresh();
    } catch {
      setError("Could not reach FonLock. Try again.");
    } finally {
      setBusyId("");
    }
  }

  if (businesses.length === 0) {
    return <p className="empty-state">No business registrations yet.</p>;
  }

  return (
    <div className="table-wrap">
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <table className="data-table">
        <thead>
          <tr>
            <th>Business</th>
            <th>Phone</th>
            <th>Status</th>
            <th>Records</th>
            <th>Registered</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {businesses.map((business) => (
            <tr key={business.id}>
              <td>
                <strong>{business.name}</strong>
                {business.registrationNumber ? (
                  <small>Reg. {business.registrationNumber}</small>
                ) : null}
              </td>
              <td>{business.phone ?? "—"}</td>
              <td><span className={`status-pill status-${business.status.toLowerCase()}`}>{business.status}</span></td>
              <td>{business._count.customers} customers · {business._count.devices} devices</td>
              <td>{new Date(business.createdAt).toLocaleDateString("en-KE")}</td>
              <td>
                <div className="row-actions">
                  {business.status !== "ACTIVE" ? (
                    <button
                      className="text-button"
                      disabled={busyId === business.id}
                      onClick={() => changeStatus(business.id, "ACTIVE")}
                      type="button"
                    >
                      Activate
                    </button>
                  ) : null}
                  {business.status !== "SUSPENDED" ? (
                    <button
                      className="text-button danger-button"
                      disabled={busyId === business.id}
                      onClick={() => changeStatus(business.id, "SUSPENDED")}
                      type="button"
                    >
                      Suspend
                    </button>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
