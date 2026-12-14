"use client";
/**
 * The client shell: the WebMCP provider (agent cursor + the app-wide tools), the header and the chat. A client
 * component because tools need the DOM; it is server-rendered with the page all the same, and the pages themselves
 * stay Server Components. The provider follows the URL itself (no pathname, no router hook), loads the polyfill
 * itself where the browser has no WebMCP (there is no "ready" gate) and the devtools in development. The chat's model,
 * dictation and voice mode all come from the agent server (app/api/agents): the provider reads its manifest at
 * /api/agents, and the chat offers what it enables. With ELEVENLABS_AGENT_ID on the server (`elevenLabs`, read by
 * app/layout.tsx), voice mode is the store's ElevenLabs agent instead (webmcp-agents/voice/elevenlabs.ts).
 */
import { turnstileChallenge } from "@webmcp-agents/examples-ui/lib/turnstile";
import { WebAgentsProvider } from "@webmcp-agents/client/react";
import { ObserveAgents } from "@webmcp-agents/client/telemetry";
import { type ReactNode, useState } from "react";
import { shopper } from "@/webmcp-agents/agents";
import { Header } from "@/components/header";
import { AgentChatBlock } from "@/components/web-agents/agent-chat";
import { useRouterNavigate } from "@/hooks/use-router-navigate";
import { exportSnapshot, importSnapshot, type CartCheckpoint } from "@/lib/cart-store";
import { navigate } from "@/lib/navigate";
import { tools } from "@/webmcp-agents/tools";
import { createElevenLabsVoice } from "@/webmcp-agents/voice/elevenlabs";

export function Providers({ children, elevenLabs = false }: { children: ReactNode; elevenLabs?: boolean }) {
  // the app-wide tools navigate with the App Router: no page load, so no call is lost
  useRouterNavigate();
  // one engine for the page's life; nothing loads (no package, no request) until the person starts voice mode
  const [voice] = useState(() => (elevenLabs ? createElevenLabsVoice() : undefined));
  // Server-rendered with the page: the provider loads the WebMCP polyfill in a browser without WebMCP, and the
  // tools register once it is there. In `next dev` it also installs the devtools panel (Alt+Shift+A) and
  // window.agent, which the e2e tests drive.
  return (
    // With TURNSTILE_SECRET_KEY on the server, a chat session starts only after an invisible Turnstile check: the
    // manifest carries the site key and the provider calls `challenge` for the token.
    <WebAgentsProvider tools={tools} challenge={turnstileChallenge}>
      {/* the page's runs become spans, posted to the agent server's /telemetry (a no-op until the server has OTEL_* set) */}
      <ObserveAgents />
      <Header />
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        {children}
      </main>
      {/* bottom-left in dev: the devtools launcher has the other corner */}
      <AgentChatBlock
        agent={shopper}
        // the server's default model; dictation in the composer and voice mode above it come from its manifest (the
        // registry's voice blocks, on the chat's own hooks)
        position={process.env.NODE_ENV === "production" ? "bottom-right" : "bottom-left"}
        voice={voice}
        getSnapshot={exportSnapshot}
        applySnapshot={({ url, app }) => {
          if (app) importSnapshot(app as CartCheckpoint);
          if (url) navigate(url);
        }}
      />
    </WebAgentsProvider>
  );
}
