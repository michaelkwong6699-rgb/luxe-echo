import type { ReactNode } from "react";
import type { Metadata } from "next";
import "../../globals.css";

export const metadata: Metadata = { title: "Luxe Echo Admin", robots: { index: false, follow: false } };

/** Admin shell (English only, DESIGN.md §9). Auth, 2FA and RBAC arrive in M4. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-paper">{children}</body>
    </html>
  );
}
