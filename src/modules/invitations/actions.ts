"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { id } from "@/lib/forms/fields";
import { deliveryMessage, resendInvitation, revokeInvitation } from "./service";

export const resend = action({ schema: z.object({ id }) }, async (input, actor) => {
  return deliveryMessage(await resendInvitation(actor, input.id), "Invitation resent. Earlier links no longer work.");
});

export const revoke = action({ schema: z.object({ id }), permission: "users.manage" }, async (input, actor) => {
  await revokeInvitation(actor, input.id);
  return "Invitation revoked. The link no longer works and the account is deactivated.";
});
