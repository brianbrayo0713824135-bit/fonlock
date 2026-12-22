"use client";

import { FormEvent, useState } from "react";

type RegistrationResponse = {
  message?: string;
  error?: string;
};

export default function RegisterPage() {
  const [businessName, setBusinessName] = useState("");
  const [businessPhone, setBusinessPhone] = useState("+254");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSubmitting(true);

    try {
      const response = await fetch("/api/businesses/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName,
          businessPhone,
          registrationNumber,
          ownerEmail,
          password,
        }),
      });
      const result = (await response.json()) as RegistrationResponse;
      if (!response.ok && response.status !== 202) {
        setError(result.error ?? "Registration could not be submitted.");
        return;
      }
      setMessage(
        result.message ??
          "Your request was received. Business accounts require review before sign-in.",
      );
    } catch {
      setError("Could not reach FonLock. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-shell">
      <a className="brand auth-brand" href="/">
        <span className="brand-mark" aria-hidden="true">F</span>
        <span>FonLock</span>
      </a>
      <section className="auth-card" aria-labelledby="register-title">
        <p className="eyebrow">BUSINESS ONBOARDING</p>
        <h1 className="auth-title" id="register-title">Register your business</h1>
        <p className="auth-description">
          New accounts are reviewed before access is enabled.
        </p>
        <form className="auth-form" onSubmit={submit}>
          <label className="form-field">
            <span>Business name</span>
            <input
              autoComplete="organization"
              maxLength={120}
              onChange={(event) => setBusinessName(event.target.value)}
              required
              value={businessName}
            />
          </label>
          <label className="form-field">
            <span>Business phone (Kenya)</span>
            <input
              autoComplete="tel"
              maxLength={13}
              onChange={(event) => setBusinessPhone(event.target.value)}
              pattern={/^\+254[17]\d{8}$/.source}
              placeholder="+254712345678"
              required
              type="tel"
              value={businessPhone}
            />
          </label>
          <label className="form-field">
            <span>Business registration number <small>(optional)</small></span>
            <input
              maxLength={64}
              onChange={(event) => setRegistrationNumber(event.target.value)}
              value={registrationNumber}
            />
          </label>
          <label className="form-field">
            <span>Administrator email</span>
            <input
              autoComplete="email"
              maxLength={254}
              onChange={(event) => setOwnerEmail(event.target.value)}
              required
              type="email"
              value={ownerEmail}
            />
          </label>
          <label className="form-field">
            <span>Password</span>
            <input
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
            <small>Use at least 12 characters.</small>
          </label>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          {message ? <p className="form-success" role="status">{message}</p> : null}
          <button className="button-primary form-submit" disabled={submitting}>
            {submitting ? "Submitting..." : "Submit for review"}
          </button>
        </form>
        <p className="auth-switch">
          Already registered? <a href="/login">Sign in</a>
        </p>
      </section>
    </main>
  );
}
