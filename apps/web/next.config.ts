import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// The .env lives at the root of the monorepo.
try {
  process.loadEnvFile("../../.env");
} catch {}

const apiUrl = process.env.API_URL ?? "http://localhost:3001";

// It only loads from and sends to the web app itself (docs/adr/0080): a foreign script does not get in and a smuggled one does not take data out.
// `'unsafe-inline'`: Next sends its scripts inline and, with pages prepared at build time, it cannot give them a nonce.
// `wasm-unsafe-eval` is the barcode reader; `unsafe-eval`, only React's helpers in development.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  cacheComponents: true,
  // It would cover the assistant's button. Development errors are still shown.
  devIndicators: false,
  partialPrefetching: true,
  // The browser talks to the API through the same origin: the session cookie is first-party.
  // No embedding in other sites, no type sniffing and no leaking paths to third parties. /api brings its own (apps/api/src/setup.ts).
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/((?!api/).*)",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    },
  ],
  // Settings › Communications became tabs of /comunicaciones; the query (pestana, plantilla…) is kept.
  redirects: async () => [{ source: "/ajustes/comunicaciones", destination: "/comunicaciones", permanent: true }],
  rewrites: async () => [{ source: "/api/v1/:path*", destination: `${apiUrl}/api/v1/:path*` }],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(nextConfig);
