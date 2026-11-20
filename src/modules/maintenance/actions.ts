"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { checkbox, id, optionalText, text } from "@/lib/forms/fields";
import { IMAGE_TYPES, storeUpload } from "@/lib/uploads";
import { MaintenanceCategory, MaintenancePhotoStage, MaintenancePriority, MaintenanceStatus } from "@/generated/prisma/enums";
import * as service from "./service";

export const createMaintenance = action(
  {
    schema: z.object({
      category: z.enum(MaintenanceCategory),
      priority: z.enum(MaintenancePriority).optional(),
      title: text(160),
      description: text(4000),
      propertyId: id,
      roomId: z.string().max(64).optional(),
    }),
    permission: "maintenance.create",
  },
  async (input, actor, form) => {
    const request = await service.createMaintenance(actor, input);
    const file = form.get("file");
    if (file instanceof File && file.size > 0) {
      const stored = await storeUpload(file, `maintenance/${request.id}`, IMAGE_TYPES, actor.userId);
      await service.addMaintenancePhoto(actor, request.id, "REPORTED", stored.storageKey);
    }
    return { redirect: `/bo/maintenance/${request.id}` };
  },
);

export const updateStatus = action(
  { schema: z.object({ id, status: z.enum(MaintenanceStatus) }), permission: "maintenance.manage" },
  async (input, actor) => {
    await service.updateMaintenanceStatus(actor, input.id, input.status);
    return "Status updated.";
  },
);

export const setPriority = action(
  { schema: z.object({ id, priority: z.enum(MaintenancePriority) }), permission: "maintenance.manage" },
  async (input, actor) => {
    await service.setMaintenancePriority(actor, input.id, input.priority);
    return "Priority updated.";
  },
);

export const assignTechnician = action(
  { schema: z.object({ id, technicianName: text(120), technicianPhone: optionalText(40) }), permission: "maintenance.manage" },
  async (input, actor) => {
    await service.assignTechnician(actor, input.id, { technicianName: input.technicianName, technicianPhone: input.technicianPhone });
    return "Responsibility assigned.";
  },
);

export const addNote = action(
  { schema: z.object({ id, message: text(2000), isInternal: checkbox }), permission: "maintenance.manage" },
  async (input, actor) => {
    await service.addMaintenanceNote(actor, input.id, input.message, input.isInternal);
    return "Note added.";
  },
);

export const uploadPhoto = action(
  { schema: z.object({ id, stage: z.enum(MaintenancePhotoStage) }), permission: "maintenance.manage" },
  async (input, actor, form) => {
    const stored = await storeUpload(form.get("file"), `maintenance/${input.id}`, IMAGE_TYPES, actor.userId);
    await service.addMaintenancePhoto(actor, input.id, input.stage, stored.storageKey);
    return "Photo added.";
  },
);
