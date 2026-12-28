import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/lib/i18n/request.ts");

const isDev = process.env.NODE_ENV !== "production";

/**
 * Content Security Policy (DESIGN.md §10). Next's inline bootstrap scripts need 'unsafe-inline' unless
 * every page is rendered per request with a nonce, which would end static and ISR caching; everything else
 * is locked down: no plugins, no framing, no foreign forms, scripts only from us and Cloudflare Turnstile.
 * Images may come from any https origin so uploaded photography on R2 works without a rebuild.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "media-src 'self' blob: https:",
  // Admin uploads go from the browser straight to R2 with pre-signed URLs (src/components/admin/upload.ts).
  `connect-src 'self' https://challenges.cloudflare.com https://*.r2.cloudflarestorage.com${isDev ? " ws:" : ""}`,
  "frame-src https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  // Ignored by browsers over plain http (local), enforced once the site is served over https.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self)" },
];

const r2Host = (() => {
  try {
    return process.env.R2_PUBLIC_URL ? new URL(process.env.R2_PUBLIC_URL).hostname : null;
  } catch {
    return null;
  }
})();

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Cached pages may be served stale while refreshing for at most an hour (Next defaults to a year).
  expireTime: 3600,
  // BullMQ ships optional drivers and argon2 a native binary; load them from node_modules at runtime.
  serverExternalPackages: ["bullmq", "ioredis", "@node-rs/argon2"],
  reactStrictMode: true,
  // forbidden() for admin pages a role may not open (DESIGN.md §14: unauthorised admin access is 403).
  experimental: { authInterrupts: true },
  images: {
    formats: ["image/avif", "image/webp"],
    // Placeholder imagery is served with a query string (DECISIONS.md, design system v2).
    localPatterns: [{ pathname: "/api/media/placeholder" }, { pathname: "/**", search: "" }],
    // Uploaded photography on R2 (M4).
    // Vercel Blob in the Vercel-only beta.
    remotePatterns: [...(r2Host ? [{ protocol: "https" as const, hostname: r2Host }] : []), { protocol: "https", hostname: "*.public.blob.vercel-storage.com" }],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // API answers are personal or live: never stored by browsers or shared caches (DESIGN.md §10).
      { source: "/api/v1/:path*", headers: [{ key: "Cache-Control", value: "private, no-store" }] },
    ];
  },
};

export default withNextIntl(nextConfig);
