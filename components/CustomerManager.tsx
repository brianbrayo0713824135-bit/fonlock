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
}: {
  customers: CustomerRow[];
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("+254");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/business/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, phone, email }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "Customer could not be created.");
        return;
      }
      setFullName("");
      setPhone("+254");
      setEmail("");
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
            maxLength={13}
            onChange={(event) => setPhone(event.target.value)}
            pattern={/^\+254[17]\d{8}$/.source}
            placeholder="+254712345678"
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
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <button className="button-primary form-submit" disabled={submitting}>
          {submitting ? "Saving..." : "Create customer"}
        </button>
      </form>

      <section className="records-panel" aria-labelledby="customer-list-title">
        <h2 id="customer-list-title">Customers</h2>
        {customers.length === 0 ? (
          <p className="empty-state">No customers have been added.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Customer</th><th>Phone</th><th>Reference</th><th>Added</th></tr>
              </thead>
              <tbody>
                {customers.map((customer) => (
                  <tr key={customer.id}>
                    <td><strong>{customer.fullName}</strong>{customer.email ? <small>{customer.email}</small> : null}</td>
                    <td>{customer.phone}</td>
                    <td>{customer.reference}</td>
                    <td>{new Date(customer.createdAt).toLocaleDateString("en-KE")}</td>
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
