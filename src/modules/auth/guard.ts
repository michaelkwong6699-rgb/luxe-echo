import { redirect } from "@/lib/i18n/navigation";
import { currentCustomer } from "./session";

/** Server-component guard: returns the signed-in client or sends them to sign in. */
export async function requireCustomer(locale: string, next: string) {
  const c = await currentCustomer();
  if (!c) return redirect({ href: `/account/login?next=${encodeURIComponent(next)}`, locale });
  return c;
}
