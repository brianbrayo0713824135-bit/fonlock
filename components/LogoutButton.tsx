"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LogoutButton() {
  const router = useRouter();
  const [error, setError] = useState("");

  async function logout() {
    setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        setError("Sign-out failed. Please try again.");
        return;
      }
      router.replace("/login");
      router.refresh();
    } catch {
      setError("Could not reach FonLock. Please try again.");
    }
  }

  return (
    <div className="logout-control">
      <button className="button-secondary" onClick={logout} type="button">
        Sign out
      </button>
      {error ? <span className="form-error" role="alert">{error}</span> : null}
    </div>
  );
}
