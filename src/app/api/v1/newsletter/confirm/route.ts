import { NextResponse, type NextRequest } from "next/server";
import { BRAND } from "@/lib/brand";
import { clientIp } from "@/lib/http/api";
import { confirmNewsletter } from "@/modules/notify/service";

export async function GET(req: NextRequest) {
  const locale = await confirmNewsletter(req.nextUrl.searchParams.get("token") ?? "", clientIp(req));
  const dest = locale ? `/${locale}?subscribed=1` : "/en?subscribed=expired";
  return NextResponse.redirect(new URL(dest, BRAND.siteUrl), 303);
}
