"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { email, id, optionalText, text } from "@/lib/forms/fields";
import * as service from "./service";

const landlord = z.object({
  contactName: text(120),
  email,
  companyName: optionalText(160),
  phone: optionalText(40),
  addressLine: optionalText(200),
  city: optionalText(100),
  postcode: optionalText(20),
  country: optionalText(100),
  taxNumber: optionalText(40),
  notes: optionalText(2000),
});

export const createLandlord = action({ schema: landlord, permission: "landlords.write" }, async (input, actor) => {
  const created = await service.createLandlord(actor, input);
  return { redirect: `/bo/landlords/${created.id}` };
});

export const updateLandlord = action({ schema: landlord.extend({ id }), permission: "landlords.write" }, async ({ id: landlordId, ...input }, actor) => {
  await service.updateLandlord(actor, landlordId, input);
  return "Landlord updated.";
});

export const archiveLandlord = action({ schema: z.object({ id }), permission: "landlords.write" }, async (input, actor) => {
  await service.archiveLandlord(actor, input.id);
  return { redirect: "/bo/landlords" };
});
