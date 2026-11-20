"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { checkbox, id, optionalText, text } from "@/lib/forms/fields";
import { DOCUMENT_TYPES, storeUpload } from "@/lib/uploads";
import { DocumentCategory } from "@/generated/prisma/enums";
import * as service from "./service";

export const uploadDocument = action(
  {
    schema: z.object({
      title: text(160),
      category: z.enum(DocumentCategory),
      studentId: z.string().max(64).optional(),
      landlordId: z.string().max(64).optional(),
      propertyId: z.string().max(64).optional(),
    }),
    permission: "documents.write",
  },
  async (input, actor, form) => {
    const stored = await storeUpload(form.get("file"), "documents", DOCUMENT_TYPES, actor.userId);
    await service.createDocument(actor, input, stored);
    return "Document uploaded.";
  },
);

export const uploadVersion = action({ schema: z.object({ id }), permission: "documents.write" }, async (input, actor, form) => {
  const stored = await storeUpload(form.get("file"), `documents/${input.id}`, DOCUMENT_TYPES, actor.userId);
  await service.addDocumentVersion(actor, input.id, stored);
  return "New version uploaded.";
});

export const deleteDocument = action({ schema: z.object({ id }), permission: "documents.write" }, async (input, actor) => {
  await service.deleteDocument(actor, input.id);
  return "Document deleted.";
});

export const createTemplate = action(
  {
    schema: z.object({
      name: text(160),
      category: z.enum(DocumentCategory),
      description: optionalText(500),
      bodyText: optionalText(20000),
    }),
    permission: "documents.write",
  },
  async (input, actor, form) => {
    const file = form.get("file");
    let storageKey: string | undefined;
    let fileName: string | undefined;
    if (file instanceof File && file.size > 0) {
      const stored = await storeUpload(file, "templates", ["application/pdf"], actor.userId);
      storageKey = stored.storageKey;
      fileName = stored.fileName;
    }
    await service.createDocumentTemplate(actor, { ...input, storageKey, fileName });
    return "Document template created.";
  },
);

export const toggleTemplate = action(
  { schema: z.object({ id, isActive: checkbox }), permission: "documents.write" },
  async (input, actor) => {
    await service.toggleTemplateActive(actor, input.id, input.isActive);
    return "Template updated.";
  },
);
