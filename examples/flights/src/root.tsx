/**
 * The layout every page renders in: the WebMCP provider, header and footer. The provider follows the URL itself,
 * so the results tools' `match` needs nothing from React Router, and installs the devtools panel in development.
 */
import { AgentChat } from "@webmcp-agents/client/chat";
import { turnstileChallenge } from "@webmcp-agents/examples-ui/lib/turnstile";
import { createLocalLLM } from "@webmcp-agents/client/local";
import { WebAgentsProvider } from "@webmcp-agents/client/react";
import { Outlet, ScrollRestoration } from "react-router";
import { Footer } from "./components/footer";
import { Header } from "./components/header";
import { navigate } from "./lib/navigate";
import { exportSnapshot, importSnapshot, type BookingCheckpoint } from "./store/booking";
import { concierge } from "./webmcp-agents/agents";
import { tools } from "./webmcp-agents/tools";
import { speaker, transcriber } from "./webmcp-agents/voice";

// The chat's switcher: the agent server's `default` model (api/agents/[...path].ts `models`) and an on-device model,
// once per page; the on-device one downloads only after the person's click. Both follow the `concierge` agent
// (src/webmcp-agents/agents.ts): the server reads it from its own list, the on-device model here. Two on-device models
// to pick from: the default, and a larger one for machines with the memory for it.
const local = createLocalLLM({ models: ["onnx-community/Qwen3-0.6B-ONNX", "onnx-community/Qwen3-1.7B-ONNX"] });

export function Root() {
  return (
    // With TURNSTILE_SECRET_KEY on the server, a chat session starts only after an invisible Turnstile check: the
    // manifest carries the site key and the provider calls `challenge` for the token.
    <WebAgentsProvider tools={tools} challenge={turnstileChallenge}>
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <div className="flex min-h-dvh flex-col">
        <Header />
        <main id="main" className="flex-1">
          <Outlet />
        </main>
        <Footer />
      </div>
      {/* inside the provider: the assistant sees exactly the tools this page has on */}
      <AgentChat
        model="default"
        llm={local}
        agent={concierge}
        title="Assistant"
        // dictation with the browser's on-device recognition, and read-aloud of replies with an on-device voice
        transcriber={transcriber}
        speaker={speaker}
        position={import.meta.env.DEV ? "bottom-left" : "bottom-right"}
        getSnapshot={exportSnapshot}
        applySnapshot={({ url, app }) => {
          if (app) importSnapshot(app as BookingCheckpoint);
          if (url) navigate(url);
        }}
      />
      <ScrollRestoration />
    </WebAgentsProvider>
  );
}
