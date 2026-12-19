"use client";

export function SignOutButton() {
  return (
    <button
      type="button"
      className="mt-4 link-hair text-ink"
      data-testid="admin-sign-out"
      onClick={() => void fetch("/api/v1/admin/auth/logout", { method: "POST" }).finally(() => window.location.assign("/admin/login"))}
    >
      Sign out
    </button>
  );
}
