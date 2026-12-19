import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, ok, parseJson } from "@/lib/http/api";
import { clientIpFrom } from "@/modules/staff/ip";
import { completeStaffLogin } from "@/modules/staff/service";
import { writeAdminCookie } from "@/modules/staff/guard";
import { MFA_COOKIE, authError, writeMfaCookie } from "../shared";

const schema = z.object({ code: z.string().trim().regex(/^\d{3}\s?\d{3}$/, "Enter the 6-digit code.") });

/** Step 2: the authenticator code. Opens the admin session. */
export async function POST(req: NextRequest) {
  const token = req.cookies.get(MFA_COOKIE)?.value;
  if (!token) return fail(401, "expired", "Your sign-in has expired. Please start again.");
  const parsed = await parseJson(req, schema);
  if ("error" in parsed) return parsed.error;
  try {
    const session = await completeStaffLogin(token, parsed.data.code, { ip: clientIpFrom(req.headers), userAgent: req.headers.get("user-agent") });
    return writeMfaCookie(writeAdminCookie(ok({ signedIn: true }), session), null);
  } catch (err) {
    return authError(err, "admin.verify");
  }
}
