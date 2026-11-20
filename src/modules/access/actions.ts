"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { id } from "@/lib/forms/fields";
import { AccessSubjectType } from "@/generated/prisma/enums";
import * as service from "./service";

export const generatePortalLink = action(
  {
    schema: z.object({
      subjectType: z.enum(AccessSubjectType),
      subjectId: id,
      sendEmail: z.enum(["true", "false"]).optional(),
      actionName: z.string().max(60).optional(),
    }),
  },
  async (input, actor) => {
    const result = await service.generateAccessLink(actor, {
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      sendEmail: input.sendEmail !== "false",
      actionName: input.actionName,
    });
    return `Access link generated: ${result.url}${result.emailSent ? " (emailed)" : ""}`;
  },
);

export const revokePortalLinks = action(
  {
    schema: z.object({ subjectType: z.enum(AccessSubjectType), subjectId: id }),
  },
  async (input, actor) => {
    await service.revokeAccessLinks(actor, input.subjectType, input.subjectId);
    return "Access link revoked. Any earlier link immediately stopped working.";
  },
);
