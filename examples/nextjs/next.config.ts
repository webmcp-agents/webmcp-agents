import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the shared shadcn/ui components ship as TypeScript source (examples/ui): Next compiles them like app code
  transpilePackages: ["@webmcp-agents/examples-ui"],
  // React's taint APIs: a Server Component can't hand the API key to a client component by accident (the agent
  // server's `onSecret` in app/api/agents/[[...path]]/route.ts)
  experimental: { taint: true },
  // no "N" badge in development: it sits bottom-left, on the chat composer's first control (the dictation button)
  devIndicators: false,
  // the skills are read from disk when the agent server loads (app/api/agents/[[...path]]/route.ts): the function needs
  // the files with it
  outputFileTracingIncludes: { "/api/agents/[[...path]]": ["./skills/**/*"] },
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
