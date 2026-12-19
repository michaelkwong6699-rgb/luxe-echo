import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/lib/i18n/request.ts");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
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
  // BullMQ ships optional drivers that should not be bundled; load it from node_modules at runtime.
  serverExternalPackages: ["bullmq", "ioredis"],
  reactStrictMode: true,
  // forbidden() for admin pages a role may not open (DESIGN.md §14: unauthorised admin access is 403).
  experimental: { authInterrupts: true },
  images: {
    formats: ["image/avif", "image/webp"],
    // Placeholder imagery is served with a query string (DECISIONS.md, design system v2).
    localPatterns: [{ pathname: "/api/media/placeholder" }, { pathname: "/**", search: "" }],
    // Uploaded photography on R2 (M4).
    remotePatterns: r2Host ? [{ protocol: "https", hostname: r2Host }] : [],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default withNextIntl(nextConfig);
