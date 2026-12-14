import { slotProps, useChatContext, usePart } from "../customize/context";
import { type SuggestionsState, useSuggestions } from "../hooks/use-suggestions";
import { Button } from "../primitives/button";
import { cn } from "../primitives/cn";

/**
 * Starter prompts for an empty conversation. The slot (design D8): calls `useSuggestions` once, then renders
 * `components.Suggestions` when the page replaced it, else `SuggestionsView`.
 */
export function Suggestions({ items, onPick }: { items: readonly string[]; onPick(text: string): void }) {
  const ctx = useChatContext();
  const state = useSuggestions({ items, onPick });
  const Custom = ctx.components.Suggestions;
  if (Custom) return <Custom {...slotProps(ctx, "suggestions", "wa-chat__suggestions")} items={state.items} pick={state.pick} />;
  return <SuggestionsView {...state} />;
}

/** The built-in prompts, markup only: a labelled list of outline buttons that wrap their text. */
export function SuggestionsView({ items, pick }: SuggestionsState) {
  const { t } = useChatContext();
  const part = usePart();
  const list = part("suggestions", "wa-chat__suggestions");
  return (
    <ul
      {...list}
      className={cn("wa:m-0 wa:flex wa:list-none wa:flex-col wa:items-start wa:gap-md wa:p-0", list.className)}
      aria-label={t("suggestions.label")}
    >
      {items.map((s) => {
        const button = part("suggestion");
        return (
          <li key={s} {...part("suggestionItem")}>
            <Button
              {...button}
              variant="outline"
              className={cn(
                "wa:h-auto wa:min-h-control-md wa:rounded-pill wa:px-lg wa:py-sm wa:text-start wa:whitespace-normal",
                button.className,
              )}
              onPress={() => pick(s)}
            >
              {s}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
