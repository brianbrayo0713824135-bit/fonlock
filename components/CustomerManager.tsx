"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export type CustomerRow = {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  reference: string;
  createdAt: string;
};

export default function CustomerManager({
  customers,
  canManage,
}: {
  customers: CustomerRow[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("+254");
  const [email, setEmail] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerRow | null>(
    null,
  );
  const [editFullName, setEditFullName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editAccountPassword, setEditAccountPassword] = useState("");
  const [editError, setEditError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/business/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, phone, email, accountPassword: accountPassword || undefined }),
      });
      if (!response.ok) {
        const result = (await response.json().catch(() => ({}))) as { error?: string };
        setError(result.error ?? `Customer could not be created (HTTP ${response.status}).`);
        return;
      }
      setFullName("");
      setPhone("+254");
      setEmail("");
      setAccountPassword("");
      router.refresh();
    } catch {
      setError("Could not reach FonLock. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function startEditing(customer: CustomerRow) {
    setEditingCustomer(customer);
    setEditFullName(customer.fullName);
    setEditPhone(customer.phone);
    setEditEmail(customer.email ?? "");
    setEditAccountPassword("");
    setEditError("");
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingCustomer) {
      return;
    }

    setEditError("");
    setSavingEdit(true);
    try {
      const response = await fetch(
        `/api/business/customers/${editingCustomer.id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: editFullName,
            phone: editPhone,
            email: editEmail,
            accountPassword: editAccountPassword || undefined,
          }),
        },
      );
      if (!response.ok) {
        const result = (await response.json().catch(() => ({}))) as { error?: string };
        setEditError(result.error ?? `Customer could not be updated (HTTP ${response.status}).`);
        return;
      }
      setEditingCustomer(null);
      router.refresh();
    } catch {
      setEditError("Could not reach FonLock. Try again.");
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <div className="manager-layout">
      {canManage ? (
        <form className="manager-form" onSubmit={submit}>
        <h2>Add customer</h2>
        <label className="form-field">
          <span>Full name</span>
          <input
            autoComplete="name"
            maxLength={120}
            onChange={(event) => setFullName(event.target.value)}
            required
            value={fullName}
          />
        </label>
        <label className="form-field">
          <span>Phone number</span>
          <input
            autoComplete="tel"
            maxLength={16}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="+254712345678 or 0712345678"
            required
            type="tel"
            value={phone}
          />
        </label>
        <label className="form-field">
          <span>Email <small>(optional)</small></span>
          <input
            autoComplete="email"
            maxLength={254}
            onChange={(event) => setEmail(event.target.value)}
            type="email"
            value={email}
          />
        </label>
        {email ? (
          <label className="form-field">
            <span>Customer portal password <small>(12+ characters, optional)</small></span>
            <input
              autoComplete="new-password"
              minLength={12}
              onChange={(event) => setAccountPassword(event.target.value)}
              type="password"
              value={accountPassword}
            />
          </label>
        ) : null}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <button className="button-primary form-submit" disabled={submitting}>
          {submitting ? "Saving..." : "Create customer"}
        </button>
        </form>
      ) : null}

      <section className="records-panel" aria-labelledby="customer-list-title">
        <h2 id="customer-list-title">Customers</h2>
        {canManage && editingCustomer ? (
          <form className="customer-edit-form" onSubmit={saveEdit}>
            <label className="form-field">
              <span>Full name</span>
              <input
                autoComplete="name"
                maxLength={120}
                onChange={(event) => setEditFullName(event.target.value)}
                required
                value={editFullName}
              />
            </label>
            <label className="form-field">
              <span>Phone number</span>
              <input
                autoComplete="tel"
                maxLength={16}
                onChange={(event) => setEditPhone(event.target.value)}
                placeholder="+254712345678 or 0712345678"
                required
                type="tel"
                value={editPhone}
              />
            </label>
            <label className="form-field">
              <span>Email <small>(optional)</small></span>
              <input
                autoComplete="email"
                maxLength={254}
                onChange={(event) => setEditEmail(event.target.value)}
                type="email"
                value={editEmail}
              />
            </label>
            {editEmail ? (
              <label className="form-field">
                <span>Reset portal password <small>(12+ characters, optional)</small></span>
                <input
                  autoComplete="new-password"
                  minLength={12}
                  onChange={(event) => setEditAccountPassword(event.target.value)}
                  type="password"
                  value={editAccountPassword}
                />
              </label>
            ) : null}
            {editError ? (
              <p className="form-error" role="alert">{editError}</p>
            ) : null}
            <div className="customer-edit-actions">
              <button className="button-primary" disabled={savingEdit}>
                {savingEdit ? "Saving..." : "Save changes"}
              </button>
              <button
                className="text-button"
                disabled={savingEdit}
                onClick={() => setEditingCustomer(null)}
                type="button"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : null}
        {customers.length === 0 ? (
          <p className="empty-state">No customers have been added.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Customer</th><th>Phone</th><th>Reference</th><th>Added</th>
                  {canManage ? <th>Action</th> : null}
                </tr>
              </thead>
              <tbody>
                {customers.map((customer) => (
                  <tr key={customer.id}>
                    <td><strong>{customer.fullName}</strong>{customer.email ? <small>{customer.email}</small> : null}</td>
                    <td>{customer.phone}</td>
                    <td>{customer.reference}</td>
                    <td>{new Date(customer.createdAt).toLocaleDateString("en-KE")}</td>
                    {canManage ? (
                      <td>
                        <button
                          aria-label={`Edit customer ${customer.fullName}`}
                          className="text-button"
                          onClick={() => startEditing(customer)}
                          type="button"
                        >
                          Edit
                        </button>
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
