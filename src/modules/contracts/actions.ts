"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { id } from "@/lib/forms/fields";
import * as service from "./service";

export const sendContract = action({ schema: z.object({ id }), permission: "contracts.write" }, async (input, actor) => {
  await service.sendContract(actor, input.id);
  return "Sent for signature.";
});

export const cancelContract = action({ schema: z.object({ id }), permission: "contracts.write" }, async (input, actor) => {
  await service.cancelContract(actor, input.id);
  return "Contract cancelled.";
});

export const reissueContract = action({ schema: z.object({ id }), permission: "contracts.write" }, async (input, actor) => {
  const fresh = await service.reissueContract(actor, input.id);
  return { redirect: `/bo/contracts/${fresh.id}` };
});
