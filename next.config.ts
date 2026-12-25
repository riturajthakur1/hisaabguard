import type { NextConfig } from "next";

const EXTENSION_SHOPPING_ORIGINS = [
  "https://www.amazon.in",
  "https://amazon.in",
  "https://m.amazon.in",
  "https://www.flipkart.com",
  "https://flipkart.com",
  "https://www.myntra.com",
  "https://www.ajio.com",
  "https://www.croma.com",
  "https://www.nykaa.com",
  "https://www.meesho.com",
  "https://www.swiggy.com",
  "https://www.zomato.com",
  "https://www.zeptonow.com",
  "https://blinkit.com",
].join(" ");

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: "/((?!$).*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(self), geolocation=()",
          },
        ],
      },
      {
        source: "/",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Content-Security-Policy",
            value: `frame-ancestors 'self' ${EXTENSION_SHOPPING_ORIGINS};`,
          },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(self), geolocation=()",
          },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
