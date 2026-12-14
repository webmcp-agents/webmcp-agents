import { AgentChat } from "@webmcp-agents/client/chat";
import { turnstileChallenge } from "@webmcp-agents/examples-ui/lib/turnstile";
import { createLocalLLM } from "@webmcp-agents/client/local";
import { createCascadeVoice } from "@webmcp-agents/client/voice";
import { createLocalSpeaker, createLocalTranscriber } from "@webmcp-agents/client/voice/local";
import { WebAgentsProvider } from "@webmcp-agents/client/react";
import { lazy, Suspense } from "react";
import { CartPanel } from "./components/cart-panel";
import { SiteNav } from "./components/site-nav";
import { usePage } from "./hooks/use-page";
import { Orders } from "./pages/orders";
import { Shop } from "./pages/shop";
import { exportSnapshot, importSnapshot, type CartCheckpoint } from "./store/cart";
import { tools } from "./webmcp-agents/tools";

// The provider installs the devtools panel in development. `?tanstack` shows them as a tab in TanStack Devtools
// instead: the provider's panel is off (devtools={false}) and devtools.tsx places the tab. Dev only: the condition
// guards the import() itself, so the production bundle has no devtools.
const TANSTACK = import.meta.env.DEV && new URLSearchParams(location.search).has("tanstack");
const Devtools = TANSTACK ? lazy(() => import("./devtools")) : () => null;

// The chat's switcher: the agent server's `default` model (api/agents/[...path].ts `models`) and an on-device model,
// once per page; the on-device one downloads only after the person's click. Two on-device models to pick from: the
// default, and a larger one for machines with the memory for it.
const local = createLocalLLM({ models: ["onnx-community/Qwen3-0.6B-ONNX", "onnx-community/Qwen3-1.7B-ONNX"] });

// Voice mode: the chat's voice button. The person's words are heard and the replies spoken on the device (Whisper base
// and Supertonic 3, downloaded only after the person agrees); the agent is whichever model the chat runs, the server's
// by default. With the on-device agent picked too, a spoken turn makes no network request.
const voice = createCascadeVoice({ transcriber: createLocalTranscriber(), speaker: createLocalSpeaker() });

export default function App() {
  const { page } = usePage();

  return (
    // With TURNSTILE_SECRET_KEY on the server, a chat session starts only after an invisible Turnstile check: the
    // manifest carries the site key and the provider calls `challenge` for the token.
    <WebAgentsProvider tools={tools} devtools={!TANSTACK} challenge={turnstileChallenge}>
      <SiteNav />

      <main className="mx-auto grid max-w-5xl items-start gap-6 px-4 pt-6 pb-40 lg:grid-cols-[1fr_20rem]">
        {page === "orders" ? <Orders /> : <Shop />}
        <CartPanel />
      </main>

      <AgentChat
        model="default"
        llm={local}
        voice={voice}
        position={import.meta.env.DEV ? "bottom-left" : "bottom-right"}
        getSnapshot={exportSnapshot}
        applySnapshot={({ app }) => {
          if (app) importSnapshot(app as CartCheckpoint);
        }}
      />
      <Suspense>
        <Devtools />
      </Suspense>
    </WebAgentsProvider>
  );
}
