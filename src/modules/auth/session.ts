import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { newToken, sha256 } from "./crypto";

export const SESSION_COOKIE = "LE_SESSION";
const SESSION_DAYS = 30;

/** Creates a session; the cookie carries the raw token, the database only its hash. */
export async function createSession(customerId: string, meta: { ip?: string; userAgent?: string | null }) {
  const token = newToken();
  await db.session.create({
    data: { token: sha256(token), customerId, expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000), ipAddress: meta.ip, userAgent: meta.userAgent ?? undefined },
  });
  return token;
}

export function writeSessionCookie(res: NextResponse, token: string | null) {
  res.cookies.set(SESSION_COOKIE, token ?? "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.SITE_URL?.startsWith("https") === true,
    path: "/",
    maxAge: token ? SESSION_DAYS * 86_400 : 0,
  });
  return res;
}

async function customerForToken(token: string | undefined) {
  if (!token) return null;
  const s = await db.session.findUnique({ where: { token: sha256(token) }, include: { customer: true } });
  if (!s || s.expiresAt < new Date() || !s.customer || s.customer.deletedAt) return null;
  return s.customer;
}

export const customerFromRequest = (req: NextRequest) => customerForToken(req.cookies.get(SESSION_COOKIE)?.value);

/** For server components. */
export async function currentCustomer() {
  return customerForToken((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function destroySession(token: string | undefined) {
  if (token) await db.session.deleteMany({ where: { token: sha256(token) } });
}
