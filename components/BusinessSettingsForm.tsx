"use client";

import { FormEvent, useState } from "react";

export default function BusinessSettingsForm({
  initialName,
  initialPhone,
  initialRegistrationNumber,
}: {
  initialName: string;
  initialPhone: string;
  initialRegistrationNumber: string;
}) {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [registrationNumber, setRegistrationNumber] = useState(
    initialRegistrationNumber,
  );
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaved("");
    setSaving(true);
    try {
      const response = await fetch("/api/business/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone, registrationNumber }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "Business settings could not be saved.");
        return;
      }
      setSaved("Business settings saved.");
    } catch {
      setError("Could not reach FonLock. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="manager-form" onSubmit={submit}>
      <label className="form-field">
        <span>Business name</span>
        <input
          autoComplete="organization"
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
          required
          value={name}
        />
      </label>
      <label className="form-field">
        <span>Business phone</span>
        <input
          autoComplete="tel"
          maxLength={13}
          onChange={(event) => setPhone(event.target.value)}
          pattern={/^\+254[17]\d{8}$/.source}
          required
          type="tel"
          value={phone}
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
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {saved ? <p className="form-success" role="status">{saved}</p> : null}
      <button className="button-primary" disabled={saving}>
        {saving ? "Saving..." : "Save business settings"}
      </button>
    </form>
  );
}
