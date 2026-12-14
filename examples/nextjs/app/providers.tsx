"use client";
/**
 * The client shell: the WebMCP provider (agent cursor + the app-wide tools), the header and the chat. A client
 * component because tools need the DOM; it is server-rendered with the page all the same, and the pages themselves
 * stay Server Components. The provider follows the URL itself (no pathname, no router hook), loads the polyfill
 * itself where the browser has no WebMCP (there is no "ready" gate) and the devtools in development. The chat takes
 * the voice pieces from webmcp-agents/voice: dictation through /api/agents/transcribe, voice mode through
 * /api/agents/realtime.
 */
import { createCloudAdapter, turnstileHeaders } from "@webmcp-agents/chat";
import { WebAgentsProvider } from "@webmcp-agents/react";
import { ObserveAgents } from "@webmcp-agents/telemetry/react";
import type { ReactNode } from "react";
import { shopper } from "@/webmcp-agents/agents";
import { Header } from "@/components/header";
import { AgentChatBlock } from "@/components/web-agents/agent-chat";
import { useRouterNavigate } from "@/hooks/use-router-navigate";
import { exportSnapshot, importSnapshot, type CartCheckpoint } from "@/lib/cart-store";
import { navigate } from "@/lib/navigate";
import { tools } from "@/webmcp-agents/tools";
import { transcriber, voice } from "@/webmcp-agents/voice";

// With a Turnstile site key (public), a chat session starts only after an invisible Turnstile check; the route checks
// the token with TURNSTILE_SECRET_KEY (server-only, never NEXT_PUBLIC_).
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
// once per page: the cloud adapter checks the agent server (/api/agents) on first use
const ADAPTERS = [
  createCloudAdapter({ api: "/api/agents/chat", sessionHeaders: SITE_KEY ? turnstileHeaders({ siteKey: SITE_KEY }) : undefined }),
];

export function Providers({ children }: { children: ReactNode }) {
  // the app-wide tools navigate with the App Router: no page load, so no call is lost
  useRouterNavigate();
  // Server-rendered with the page: the provider loads the WebMCP polyfill in a browser without WebMCP, and the
  // tools register once it is there. In `next dev` it also installs the devtools panel (Alt+Shift+A) and
  // window.agent, which the e2e tests drive.
  return (
    <WebAgentsProvider tools={tools}>
      {/* the page's runs become spans, posted to /api/agents/telemetry (a no-op until the server has OTEL_* set) */}
      <ObserveAgents exporters={["/api/agents/telemetry"]} />
      <Header />
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        {children}
      </main>
      {/* bottom-left in dev: the devtools launcher has the other corner */}
      <AgentChatBlock
        adapters={ADAPTERS}
        agent={shopper}
        // dictation in the composer and voice mode above it: the registry's voice blocks, on the chat's own hooks
        transcriber={transcriber}
        voice={voice}
        position={process.env.NODE_ENV === "production" ? "bottom-right" : "bottom-left"}
        getSnapshot={exportSnapshot}
        applySnapshot={({ url, app }) => {
          if (app) importSnapshot(app as CartCheckpoint);
          if (url) navigate(url);
        }}
      />
    </WebAgentsProvider>
  );
}
