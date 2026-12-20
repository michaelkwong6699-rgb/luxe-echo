/** Role → permission matrix (DESIGN.md §9). Enforced on every admin write from M4. */
export type StaffRole = "owner" | "manager" | "ops" | "support" | "warehouse" | "content";
export type Area =
  | "products" | "orders" | "orders.read" | "customers" | "crm" | "tickets"
  | "appointments" | "discounts" | "content" | "media" | "qc" | "shipping"
  | "staff" | "settings" | "reviews"
  /** Data export and erasure requests (GDPR/CCPA). */
  | "privacy";

const MATRIX: Record<StaffRole, readonly Area[] | "*"> = {
  owner: "*",
  manager: ["products", "orders", "orders.read", "customers", "crm", "tickets", "appointments", "discounts", "content", "media", "qc", "shipping", "reviews", "privacy"],
  ops: ["products", "orders", "orders.read"],
  support: ["orders.read", "tickets", "customers", "appointments"],
  warehouse: ["qc", "shipping"],
  content: ["content", "media"],
};

export function can(role: StaffRole, area: Area): boolean {
  const allowed = MATRIX[role];
  return allowed === "*" || allowed.includes(area);
}
