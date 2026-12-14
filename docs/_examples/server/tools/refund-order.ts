import { defineServerTool } from "@webmcp-agents/chat/server";
import { z } from "zod";

import { refunds, requireUser } from "./backend";

export const refundOrder = defineServerTool({
  id: "refund_order",
  title: "Refund an order",
  description:
    "Refunds one of the signed-in user's orders. Use it when they " +
    "ask for their money back; ask which order first. Answers the " +
    "refund's id.",
  inputSchema: z.object({
    orderId: z.string().describe('The order number, e.g. "1042".'),
  }),

  // It moves money: the person confirms in the chat first.
  confirm: true,

  // Who is asking comes from the request, never from the model.
  execute: async ({ orderId }, { request }) => {
    const user = await requireUser(request);
    return refunds.create(user, orderId);
  },

  // All the browser sees of the result (after the redactor).
  display: (refund) => `Refunded order ${refund.orderId}`,
});
