"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { id, text } from "@/lib/forms/fields";
import { DOCUMENT_TYPES, storeUpload } from "@/lib/uploads";
import { DocumentCategory } from "@/generated/prisma/enums";
import * as service from "./service";

const link = z.string().max(64).optional();

export const uploadDocument = action(
  { schema: z.object({ title: text(160), category: z.enum(DocumentCategory), studentId: link, landlordId: link, propertyId: link }), permission: "documents.write" },
  async (input, actor, form) => {
    const stored = await storeUpload(form.get("file"), "documents", DOCUMENT_TYPES, actor.userId);
    await service.createDocument(actor, input, stored);
    return "Document uploaded.";
  },
);

export const uploadVersion = action({ schema: z.object({ id }), permission: "documents.write" }, async (input, actor, form) => {
  const stored = await storeUpload(form.get("file"), "documents", DOCUMENT_TYPES, actor.userId);
  await service.addDocumentVersion(actor, input.id, stored);
  return "New version uploaded.";
});

export const deleteDocument = action({ schema: z.object({ id }), permission: "documents.write" }, async (input, actor) => {
  await service.deleteDocument(actor, input.id);
  return "Document deleted.";
});
