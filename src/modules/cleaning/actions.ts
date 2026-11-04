"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { zonedDateTime } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { checkbox, id, optionalText, text } from "@/lib/forms/fields";
import { IMAGE_TYPES, storeUpload } from "@/lib/uploads";
import { PhotoStage } from "@/generated/prisma/enums";
import * as service from "./service";

const when = z.string({ error: "Choose a date and time." }).regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a date and time.");

export const createTask = action(
  {
    schema: z.object({
      propertyId: id,
      roomId: z.string().max(64).optional(),
      assignedToId: id,
      title: text(160),
      instructions: optionalText(2000),
      scheduledFor: when,
      checklist: optionalText(2000).transform((v) => (v ?? "").split("\n").map((l) => l.trim()).filter(Boolean)),
    }),
    permission: "cleaning.manage",
  },
  async (input, actor) => {
    const { timeZone } = await getSettings();
    const task = await service.createCleaningTask(actor, { ...input, scheduledFor: zonedDateTime(input.scheduledFor, timeZone) });
    return { redirect: `/bo/cleaning/${task.id}` };
  },
);

export const reassignTask = action({ schema: z.object({ id, assignedToId: id }), permission: "cleaning.manage" }, async (input, actor) => {
  await service.reassignCleaningTask(actor, input.id, input.assignedToId);
  return "Task reassigned.";
});

export const advanceTask = action({ schema: z.object({ id, step: z.enum(["accept", "reject", "start"]) }), permission: "cleaning.work" }, async (input, actor) => {
  await service.advanceTask(actor, input.id, input.step);
});

export const toggleChecklist = action({ schema: z.object({ id, isDone: checkbox }), permission: "cleaning.work" }, async (input, actor) => {
  await service.setChecklistItem(actor, input.id, input.isDone);
});

export const uploadPhoto = action({ schema: z.object({ id, stage: z.enum(PhotoStage) }), permission: "cleaning.work" }, async (input, actor, form) => {
  await service.getCleaningTask(actor, input.id);
  const stored = await storeUpload(form.get("file"), `cleaning/${input.id}`, IMAGE_TYPES, actor.userId);
  await service.addCleaningPhoto(actor, input.id, input.stage, stored.storageKey);
  return "Photo added.";
});

export const completeTask = action({ schema: z.object({ id, note: optionalText(2000) }), permission: "cleaning.work" }, async (input, actor) => {
  await service.completeTask(actor, input.id, input.note);
  return { message: "Task completed.", redirect: "/cleaner/tasks" };
});

export const reportProblem = action({ schema: z.object({ id, problem: text(1000) }), permission: "cleaning.work" }, async (input, actor) => {
  await service.reportProblem(actor, input.id, input.problem);
  return "Problem reported.";
});
