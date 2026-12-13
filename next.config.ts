import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["linkedom", "@mozilla/readability", "turndown"],
};

export default nextConfig;
