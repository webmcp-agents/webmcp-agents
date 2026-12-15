import { goBack } from "@webmcp-agents/client/tools";

export const tools = {
  goBack: goBack(),
};

export async function back(): Promise<string> {
  // "Went back to /products?color=blue."
  return tools.goBack.invoke();
}
