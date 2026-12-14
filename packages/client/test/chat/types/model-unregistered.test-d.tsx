/**
 * Type test for `model` without a registered server (R-CMODEL-4, D19): any string, or a list of them. Checked by the
 * package's `tsc`, never run. The registered case is its own program (`registered/`): an augmentation of `Register`
 * applies to every file of the program it is in.
 */
import { expectTypeOf } from "vitest";
import { AgentChat } from "../../../src/chat/components/AgentChat";
import type { UseAgentChatOptions } from "../../../src/chat/session/use-agent-chat";
import type { ModelName } from "../../../src/chat/session/use-chat-adapters";
import type { UseWebAgentOptions } from "../../../src/chat/session/use-web-agent";

expectTypeOf<ModelName>().toEqualTypeOf<string>();
expectTypeOf<UseAgentChatOptions["model"]>().toEqualTypeOf<string | readonly string[] | undefined>();
expectTypeOf<UseWebAgentOptions["model"]>().toEqualTypeOf<string | readonly string[] | undefined>();

export const one = <AgentChat model="anything" />;
export const several = <AgentChat model={["fast", "smrt"]} />;
