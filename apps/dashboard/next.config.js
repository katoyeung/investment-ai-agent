/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@investment-ai/shared"],
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:3007",
    NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL || "http://localhost:3008",
    NEXT_PUBLIC_MARKET_DATA_API_URL: process.env.NEXT_PUBLIC_MARKET_DATA_API_URL || "http://localhost:3002/api",
  },
};

module.exports = nextConfig;
