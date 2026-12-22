"use client";

import { useEffect, useState } from "react";

type Account = {
  customer: { fullName: string; phone: string; email: string | null };
  agreements: Array<{
    id: string;
    agreementNumber: string;
    originalPrice: string;
    deposit: string;
    financedAmount: string;
    instalmentAmount: string;
    frequency: string;
    status: string;
    startsAt: string;
    endsAt: string | null;
  }>;
};

export default function CustomerDashboard() {
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/customer/account", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(response.status === 401 ? "Please sign in again." : "Unable to load account.");
        setAccount(await response.json());
      })
      .catch((failure) => setError(failure instanceof Error ? failure.message : "Unable to load account."));
  }, []);

  async function logout() {
    await fetch("/api/customer/auth/logout", { method: "POST" });
    window.location.href = "/customer/login";
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <a className="brand" href="/"><span className="brand-mark">F</span><span>FonLock</span></a>
        <button className="button-secondary" onClick={logout}>Sign out</button>
      </header>
      <section className="dashboard-content">
        <p className="eyebrow">CUSTOMER PORTAL</p>
        <h1 className="dashboard-title">{account?.customer.fullName ?? "My account"}</h1>
        {error ? <p className="form-error">{error}</p> : null}
        {!account && !error ? <p className="dashboard-subtitle">Loading account…</p> : null}
        {account ? (
          <>
            <p className="dashboard-subtitle">{account.customer.phone}{account.customer.email ? ` • ${account.customer.email}` : ""}</p>
            <div className="dashboard-link-grid">
              {account.agreements.map((agreement) => (
                <article className="dashboard-link-card" key={agreement.id}>
                  <div>
                    <strong>{agreement.agreementNumber}</strong>
                    <small>{agreement.status} • {agreement.frequency}</small>
                    <small>Original: KES {agreement.originalPrice} • Deposit: KES {agreement.deposit}</small>
                  </div>
                </article>
              ))}
            </div>
            {account.agreements.length === 0 ? <p className="empty-state">No financing agreements are linked to this account.</p> : null}
          </>
        ) : null}
      </section>
    </main>
  );
}
