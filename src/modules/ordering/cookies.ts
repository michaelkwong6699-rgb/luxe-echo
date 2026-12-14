import type { NextRequest, NextResponse } from "next/server";
import { CART_COOKIE, CART_TTL_DAYS } from "./cart";

export const readCartToken = (req: NextRequest) => req.cookies.get(CART_COOKIE)?.value;

export function writeCartToken(res: NextResponse, token: string) {
  res.cookies.set(CART_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.SITE_URL?.startsWith("https") === true,
    path: "/",
    maxAge: CART_TTL_DAYS * 86_400,
  });
  return res;
}
