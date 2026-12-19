import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson } from "@/lib/http/api";
import { clientIpFrom } from "@/modules/staff/ip";
import { startStaffLogin } from "@/modules/staff/service";
import { authError, writeMfaCookie } from "../shared";

const schema = z.object({ email: z.email().max(254), password: z.string().min(1).max(200) });

/** Step 1 of staff sign-in: email and password. The next step is enrolment or the authenticator code. */
export async function POST(req: NextRequest) {
  const parsed = await parseJson(req, schema);
  if ("error" in parsed) return parsed.error;
  try {
    const { token, step } = await startStaffLogin(parsed.data.email, parsed.data.password, { ip: clientIpFrom(req.headers) });
    return writeMfaCookie(ok({ step }), token);
  } catch (err) {
    return authError(err, "admin.login");
  }
}
