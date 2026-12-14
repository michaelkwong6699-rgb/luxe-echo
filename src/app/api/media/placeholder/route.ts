import { NextResponse, type NextRequest } from "next/server";
import { isHex, isPlaceholderKind, renderPlaceholderSvg } from "@/modules/cms/placeholder";


/** GET /api/media/placeholder?k=tote&c=2b2926[&g=ede6da][&flip=1][&detail=1] */
export function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const kind = sp.get("k") ?? "";
  const color = sp.get("c") ?? "";
  const ground = sp.get("g") ?? undefined;
  if (!isPlaceholderKind(kind) || !isHex(color) || (ground !== undefined && !isHex(ground))) {
    return NextResponse.json({ error: { code: "bad_request", message: "Invalid placeholder parameters" } }, { status: 400 });
  }
  const svg = renderPlaceholderSvg({ kind, color, ground, flip: sp.get("flip") === "1", detail: sp.get("detail") === "1" });
  return new NextResponse(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
