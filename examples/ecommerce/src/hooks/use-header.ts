import { type ChatPanel, useChatPanel } from "@webmcp-agents/client/chat";
import { allCategories, type Category } from "../data/catalog";
import { useCart } from "./use-cart";
import { useUi } from "./use-ui";

export interface HeaderState {
  /** The shop's links, one per category (browse_category clicks them). */
  categories: readonly Category[];
  /** Items in the cart, for the badge. */
  count: number;
  /** The cart button's name, "Cart, 2 items": open_cart finds the button by it. */
  cartLabel: string;
  openCart(): void;
  /** The assistant's panel: the header's "Ask" button opens and closes it, beside the chat's own launcher. */
  chat: ChatPanel;
}

/** What the header on every page shows: the categories, the cart's count, the button that opens it, and the chat. */
export function useHeader(): HeaderState {
  const { count } = useCart();
  const { openCart } = useUi();
  const chat = useChatPanel();

  return {
    categories: allCategories(),
    count,
    cartLabel: `Cart, ${count} item${count === 1 ? "" : "s"}`,
    openCart,
    chat,
  };
}
