import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  output: "standalone",
  // В Next.js 15+ вместо experimental.serverComponentsExternalPackages
  serverExternalPackages: ["@prisma/client", "bcryptjs"],
}

export default nextConfig
