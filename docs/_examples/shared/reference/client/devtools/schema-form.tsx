import type { ModelContextToolInfo } from "@webmcp-agents/core";
import {
  SchemaForm,
  type SchemaNode,
} from "@webmcp-agents/client/devtools";
import { useState } from "react";

import { Button } from "@/components/ui/button";

// A runner for one tool: a form from its schema, a Run button.
export function Runner({ tool }: { tool: ModelContextToolInfo }) {
  // Chrome hands the schema over as a JSON string
  const raw = tool.inputSchema ?? {};
  const schema = (
    typeof raw === "string" ? JSON.parse(raw) : raw
  ) as SchemaNode;
  const [args, setArgs] = useState<unknown>({});

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void window.agent?.invoke(
          tool.name,
          args as Record<string, unknown>,
        );
      }}
    >
      <SchemaForm
        schema={schema}
        value={args}
        onChange={setArgs}
        idPrefix={`run-${tool.name}`}
      />
      <Button type="submit">Run</Button>
    </form>
  );
}
