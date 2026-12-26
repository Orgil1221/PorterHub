import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false, // it covered the lists on a phone
  // Set by demo/start.mjs --phone: this computer's address, so a phone on the same Wi-Fi can use the dev server.
  allowedDevOrigins: process.env.LAN_ADDRESS ? [process.env.LAN_ADDRESS] : undefined,
  // The demo's stand-in for Supabase, reached through the website so that a phone needs only one address.
  rewrites: async () =>
    process.env.DEMO_BACKEND ? [{ source: "/demo-backend/:path*", destination: `${process.env.DEMO_BACKEND}/:path*` }] : [],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        // Nobody can show the admin page inside their own site and trick an admin into clicking.
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    },
  ],
};

export default nextConfig;
