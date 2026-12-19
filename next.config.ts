import type { NextConfig } from "next";

// Public browser settings for this Vercel project only. API keys stay in Convex.
const hosted =
  process.env.VERCEL_ENV === "production" &&
  process.env.VERCEL_PROJECT_PRODUCTION_URL ===
    "blackbox-buildbreak.vercel.app";

const nextConfig: NextConfig = {
  devIndicators: false,
  env: hosted
    ? {
        NEXT_PUBLIC_HOSTED_AUTH: "true",
        NEXT_PUBLIC_CONVEX_URL: "https://terrific-fennec-195.convex.cloud",
        NEXT_PUBLIC_WORKOS_CLIENT_ID: "client_01MA88MYVBKHN7WDT8SGQJFNT3",
        NEXT_PUBLIC_WORKOS_REDIRECT_URI:
          "https://blackbox-buildbreak.vercel.app/",
      }
    : {},
};

export default nextConfig;
