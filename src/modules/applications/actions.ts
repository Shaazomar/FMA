"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { id, optionalDate, optionalText, stringList } from "@/lib/forms/fields";
import { RoomType } from "@/generated/prisma/enums";
import * as service from "./service";

const application = z.object({
  propertyId: z.string().max(64).optional(),
  preferredRoom: z.enum(RoomType).optional(),
  moveInDate: optionalDate,
  moveOutDate: optionalDate,
  message: optionalText(2000),
});

export const createAndSubmit = action({ schema: application.extend({ studentId: z.string().max(64).optional(), intent: z.enum(["draft", "submit"]).default("draft") }) }, async ({ intent, ...input }, actor) => {
  const created = await service.createApplication(actor, input);
  if (intent === "submit") await service.submitApplication(actor, created.id);
  return { redirect: actor.role === "STUDENT" ? `/student/applications/${created.id}` : `/bo/applications` };
});

export const saveAndSubmit = action({ schema: application.extend({ id, intent: z.enum(["draft", "submit"]).default("draft") }) }, async ({ id: applicationId, intent, ...input }, actor) => {
  await service.updateApplication(actor, applicationId, input);
  if (intent === "submit") await service.submitApplication(actor, applicationId);
  return intent === "submit" ? "Application submitted." : "Draft saved.";
});

export const cancelApplication = action({ schema: z.object({ id }) }, async (input, actor) => {
  await service.cancelApplication(actor, input.id);
  return "Application cancelled.";
});

export const reviewApplication = action(
  { schema: z.object({ id, decision: z.enum(["UNDER_REVIEW", "ADDITIONAL_INFO_REQUIRED", "APPROVED", "REJECTED"]), note: optionalText(2000) }), permission: "applications.review" },
  async (input, actor) => {
    await service.reviewApplication(actor, input.id, input.decision, input.note);
    return "Application updated.";
  },
);

export const bulkStartReview = action({ schema: z.object({ ids: stringList }), permission: "applications.review" }, async (input, actor) => {
  const done = await service.bulkStartReview(actor, input.ids);
  return `${done} ${done === 1 ? "application" : "applications"} moved to review.`;
});
