"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { id, optionalText, text } from "@/lib/forms/fields";
import { ContractType } from "@/generated/prisma/enums";
import * as service from "./service";

export const createContract = action(
  {
    schema: z.object({
      type: z.enum(ContractType),
      title: text(160),
      templateId: z.string().max(64).optional(),
      studentId: z.string().max(64).optional(),
      landlordId: z.string().max(64).optional(),
      propertyId: z.string().max(64).optional(),
      terms: optionalText(20000),
    }),
    permission: "contracts.write",
  },
  async (input, actor) => {
    const created = await service.createCustomContract(actor, input);
    return { redirect: `/bo/contracts/${created.id}` };
  },
);

export const sendContract = action({ schema: z.object({ id }), permission: "contracts.write" }, async (input, actor) => {
  await service.sendContract(actor, input.id);
  return "Agreement sent for signature.";
});

export const cancelContract = action({ schema: z.object({ id }), permission: "contracts.write" }, async (input, actor) => {
  await service.cancelContract(actor, input.id);
  return "Agreement cancelled.";
});

export const reissueContract = action({ schema: z.object({ id }), permission: "contracts.write" }, async (input, actor) => {
  const fresh = await service.reissueContract(actor, input.id);
  return { redirect: `/bo/contracts/${fresh.id}` };
});
