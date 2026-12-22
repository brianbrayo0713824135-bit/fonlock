"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BUSINESS_PERMISSIONS,
  BUSINESS_PERMISSION_LABELS,
  isBusinessPermission,
  type BusinessPermission,
} from "@/lib/permissions";

export type StaffRow = {
  id: string;
  fullName: string | null;
  jobTitle: string | null;
  email: string;
  permissions: string[];
  isActive: boolean;
  createdAt: string;
};

function PermissionCheckboxes({
  value,
  onChange,
}: {
  value: BusinessPermission[];
  onChange: (permissions: BusinessPermission[]) => void;
}) {
  function toggle(permission: BusinessPermission, checked: boolean) {
    onChange(
      checked
        ? [...value, permission]
        : value.filter((item) => item !== permission),
    );
  }

  return (
    <fieldset className="staff-permissions">
      <legend>Permissions</legend>
      {BUSINESS_PERMISSIONS.map((permission) => (
        <label className="staff-permission" key={permission}>
          <input
            checked={value.includes(permission)}
            onChange={(event) => toggle(permission, event.target.checked)}
            type="checkbox"
          />
          <span>{BUSINESS_PERMISSION_LABELS[permission]}</span>
        </label>
      ))}
    </fieldset>
  );
}

function StaffEditor({
  staff,
  onSaved,
}: {
  staff: StaffRow;
  onSaved: () => void;
}) {
  const [fullName, setFullName] = useState(staff.fullName ?? "");
  const [jobTitle, setJobTitle] = useState(staff.jobTitle ?? "");
  const [permissions, setPermissions] = useState(
    staff.permissions.filter(isBusinessPermission),
  );
  const [isActive, setIsActive] = useState(staff.isActive);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const body: {
        fullName: string;
        jobTitle: string | null;
        permissions: BusinessPermission[];
        isActive: boolean;
        password?: string;
      } = {
        fullName,
        jobTitle: jobTitle || null,
        permissions,
        isActive,
      };
      if (password) {
        body.password = password;
      }

      const response = await fetch(`/api/business/staff/${staff.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "Staff account could not be updated.");
        return;
      }
      setPassword("");
      onSaved();
    } catch {
      setError("Could not reach FonLock. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="staff-editor" onSubmit={submit}>
      <div className="staff-editor-heading">
        <div>
          <h3>{staff.email}</h3>
          <p>
            Added {new Date(staff.createdAt).toLocaleDateString("en-KE")}
          </p>
        </div>
        <span className={isActive ? "status-active" : "status-suspended"}>
          {isActive ? "Active" : "Suspended"}
        </span>
      </div>
      <div className="staff-fields">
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
          <span>Job title <small>(optional)</small></span>
          <input
            maxLength={80}
            onChange={(event) => setJobTitle(event.target.value)}
            value={jobTitle}
          />
        </label>
        <label className="form-field">
          <span>
            Set a new password <small>(leave blank to keep current)</small>
          </span>
          <input
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            onChange={(event) => setPassword(event.target.value)}
            type="password"
            value={password}
          />
        </label>
      </div>
      <label className="staff-active-toggle">
        <input
          checked={isActive}
          onChange={(event) => setIsActive(event.target.checked)}
          type="checkbox"
        />
        <span>Account active</span>
      </label>
      <PermissionCheckboxes onChange={setPermissions} value={permissions} />
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <button className="button-primary" disabled={saving}>
        {saving ? "Saving..." : "Save staff account"}
      </button>
    </form>
  );
}

export default function StaffManager({
  staff,
}: {
  staff: StaffRow[];
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [permissions, setPermissions] = useState<BusinessPermission[]>([]);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  async function createStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setCreating(true);
    try {
      const response = await fetch("/api/business/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          jobTitle,
          email,
          password,
          permissions,
        }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "Staff account could not be created.");
        return;
      }
      setFullName("");
      setJobTitle("");
      setEmail("");
      setPassword("");
      setPermissions([]);
      router.refresh();
    } catch {
      setError("Could not reach FonLock. Try again.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="manager-layout">
      <form className="manager-form" onSubmit={createStaff}>
        <h2>Add staff account</h2>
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
          <span>Job title <small>(optional)</small></span>
          <input
            maxLength={80}
            onChange={(event) => setJobTitle(event.target.value)}
            value={jobTitle}
          />
        </label>
        <label className="form-field">
          <span>Email address</span>
          <input
            autoComplete="email"
            maxLength={254}
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
        </label>
        <label className="form-field">
          <span>Temporary password</span>
          <input
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
          <small>Use at least 12 characters and share it privately.</small>
        </label>
        <PermissionCheckboxes onChange={setPermissions} value={permissions} />
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <button className="button-primary form-submit" disabled={creating}>
          {creating ? "Creating..." : "Create staff account"}
        </button>
      </form>

      <section className="records-panel" aria-labelledby="staff-list-title">
        <h2 id="staff-list-title">Staff accounts</h2>
        {staff.length === 0 ? (
          <p className="empty-state">No staff accounts have been added.</p>
        ) : (
          <div className="staff-list">
            {staff.map((user) => (
              <StaffEditor
                key={user.id}
                onSaved={() => router.refresh()}
                staff={user}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
