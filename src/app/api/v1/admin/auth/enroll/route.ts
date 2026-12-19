import type { NextRequest } from "next/server";
import { fail, ok } from "@/lib/http/api";
import { enrollmentFor } from "@/modules/staff/service";
import { MFA_COOKIE, authError } from "../shared";

/** The authenticator secret and QR code for a staff member who has not enrolled yet. */
export async function GET(req: NextRequest) {
  const token = req.cookies.get(MFA_COOKIE)?.value;
  if (!token) return fail(401, "expired", "Your sign-in has expired. Please start again.");
  try {
    return ok(await enrollmentFor(token));
  } catch (err) {
    return authError(err, "admin.enroll");
  }
}
