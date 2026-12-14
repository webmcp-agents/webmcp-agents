import { createCloudAdapter } from "@webmcp-agents/chat";

import { shopper } from "@/agents";
import { Button } from "@/components/ui/button";

// Once, at module scope: the adapter checks the endpoint on first
// use and keeps its status.
const cloud = createCloudAdapter({
  api: "/api/assistant",
  headers: () => ({ "x-csrf": document.cookie }),
  maxSteps: 6,
  label: "Shop assistant",
});

// An agent run on that endpoint, with no chat on the page.
export function Reorder() {
  return (
    <Button
      onClick={() =>
        shopper.invoke("Reorder my last purchase.", {
          adapter: cloud,
        })
      }
    >
      Reorder
    </Button>
  );
}
