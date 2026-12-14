import { AgentChat } from "@webmcp-agents/client/chat";
import { catalog, defineChatComponent } from "@webmcp-agents/client/ui";

const STARS = [1, 2, 3, 4, 5];

// Ask for a rating. The model reads `description`, sends an input
// that matches `inputSchema`, and gets the person's answer back.
export const askRating = defineChatComponent<
  { question: string },
  number
>({
  id: "ask_rating",
  description:
    "Ask the person to rate something from 1 to 5. Answers " +
    "with the number, or decline. Use it after an order.",
  inputSchema: {
    type: "object",
    properties: {
      question: {
        type: "string",
        description: 'What to rate, e.g. "How was delivery?"',
      },
    },
    required: ["question"],
  },
  // wait for the person's answer (a card that only shows: false)
  asks: true,
  render: ({ input, state, result, answer }) => (
    <fieldset disabled={state !== "waiting"}>
      <legend>{input.question}</legend>
      {STARS.map((n) => (
        <button
          key={n}
          type="button"
          data-answer={String(n)}
          aria-pressed={result?.value === n}
          onClick={() => answer("accept", n)}
        >
          {n}
        </button>
      ))}
    </fieldset>
  ),
});

export function Chat() {
  return <AgentChat ui={[...catalog, askRating]} />;
}
