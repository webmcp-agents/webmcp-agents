import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the shared shadcn/ui components ship as TypeScript source (examples/ui): Next compiles them like app code
  transpilePackages: ["@webmcp-agents/examples-ui"],
  // React's taint APIs: a Server Component can't hand the API key to a client component by accident (lib/env.server.ts)
  experimental: { taint: true },
  // no "N" badge in development: it sits bottom-left, on the chat composer's first control (the dictation button)
  devIndicators: false,
  // the skills are read from disk when /api/chat loads (app/api/chat/route.ts): the function needs the files with it
  outputFileTracingIncludes: { "/api/chat": ["./skills/**/*"] },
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
