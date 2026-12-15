/**
 * The layout every page renders in: the WebMCP provider, header and cart drawer. The provider follows the URL
 * itself, so it needs nothing from React Router, and installs the devtools panel in development.
 */
import { AgentChat } from "@webmcp-agents/client/chat";
import { askChoice, showCard } from "@webmcp-agents/client/ui";
import { turnstileChallenge } from "@webmcp-agents/examples-ui/lib/turnstile";
import { createLocalLLM } from "@webmcp-agents/client/local";
import { WebAgentsProvider } from "@webmcp-agents/client/react";
import { Outlet, ScrollRestoration } from "react-router";
import { CartDrawer } from "./components/cart-drawer";
import { Footer } from "./components/footer";
import { Header } from "./components/header";
import { useChatLocale } from "./hooks/use-chat-locale";
import { useUi } from "./hooks/use-ui";
import { chatTheme } from "./lib/chat-theme";
import { navigate } from "./lib/navigate";
import { exportSnapshot, importSnapshot, type CartCheckpoint } from "./store/cart";
import { ui } from "./store/ui";
import { shopper } from "./webmcp-agents/agents";
import { tools } from "./webmcp-agents/tools";

// The chat's switcher: the agent server's `default` model (api/agents/[...path].ts `models`) and an on-device model,
// once per page; the on-device one downloads only after the person's click. Both follow the `shopper` agent
// (src/webmcp-agents/agents.ts): the server reads it from its own list, the on-device model here. Two on-device models
// to pick from: the default, and a larger one for machines with the memory.
const local = createLocalLLM({ models: ["onnx-community/Qwen3-0.6B-ONNX", "onnx-community/Qwen3-1.7B-ONNX"] });
// What the assistant may show in the thread besides text: a question with options (a size, a shipping speed) and a
// product card. Only these two, so the model has two more tools to choose from, not eight.
const CHAT_UI = [askChoice, showCard];

export function Root() {
  const { cartOpen } = useUi();
  const { locale, messages, position } = useChatLocale();

  return (
    // With TURNSTILE_SECRET_KEY on the server, a chat session starts only after an invisible Turnstile check: the
    // manifest carries the site key and the provider calls `challenge` for the token.
    <WebAgentsProvider tools={tools} challenge={turnstileChallenge}>
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      {/* inert while the drawer is open: the drawer behaves as a modal without entering the top layer,
          where it would hide the agent cursor and block the devtools */}
      <div className="flex min-h-dvh flex-col" inert={cartOpen}>
        <Header />
        <main id="main" className="flex-1">
          <Outlet />
        </main>
        <Footer />
      </div>

      <CartDrawer />

      {/* inside the provider: the assistant sees exactly the tools this page has on */}
      <AgentChat
        // no launcher in the corner: the header's "Ask" button opens the chat (useChatPanel in use-header.ts)
        launcher={false}
        model="default"
        llm={local}
        agent={shopper}
        ui={CHAT_UI}
        // select a product description (or any page text) and ask about it: "Quote in chat" or Alt+Shift+Q
        textSelection
        // dictation, read-aloud and voice mode come from the agent server (`voice` in api/agents/[...path].ts): the chat
        // offers each one its manifest enables, and says so when the server has no key for it
        voiceLanguage={locale}
        title={locale === "ar" ? undefined : "Assistant"}
        theme={chatTheme}
        locale={locale}
        messages={messages}
        position={position}
        getSnapshot={() => ({ cart: exportSnapshot(), cartOpen: ui.cartOpen })}
        applySnapshot={({ url, app }) => {
          const snap = app as { cart?: CartCheckpoint; cartOpen?: boolean } | undefined;
          if (snap?.cart) importSnapshot(snap.cart);
          if (typeof snap?.cartOpen === "boolean") {
            if (snap.cartOpen) ui.openCart();
            else ui.closeCart();
          }
          if (url) navigate(url);
        }}
      />
      <ScrollRestoration />
    </WebAgentsProvider>
  );
}
