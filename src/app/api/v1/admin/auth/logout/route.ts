import type { NextRequest } from "next/server";
import { ok } from "@/lib/http/api";
import { clientIpFrom } from "@/modules/staff/ip";
import { endStaffSession } from "@/modules/staff/service";
import { ADMIN_COOKIE, writeAdminCookie } from "@/modules/staff/guard";

export async function POST(req: NextRequest) {
  await endStaffSession(req.cookies.get(ADMIN_COOKIE)?.value, { ip: clientIpFrom(req.headers) });
  return writeAdminCookie(ok({ signedOut: true }), null);
}
