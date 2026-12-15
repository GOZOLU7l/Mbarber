import type { NextConfig } from "next";

const sinIndexar = [
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Cache-Control", value: "private, no-store" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Las fuentes locales se leen al generar la tarjeta PNG en funciones Node de Vercel.
  outputFileTracingIncludes: {
    "/**": ["./assets/fonts/*.woff"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      { source: "/configuracion", headers: sinIndexar },
      { source: "/reservar", headers: [...sinIndexar, { key: "Referrer-Policy", value: "no-referrer" }] },
      { source: "/gestionar", headers: [...sinIndexar, { key: "Referrer-Policy", value: "no-referrer" }] },
      { source: "/admin/:path*", headers: sinIndexar },
      { source: "/demo/:path*", headers: sinIndexar },
      { source: "/api/:path*", headers: sinIndexar },
    ];
  },
};

export default nextConfig;
