"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { markRead } from "./service";

export const markNotificationRead = action({ schema: z.object({ id: z.string().optional() }) }, async ({ id }, actor) => {
  await markRead(actor, id);
});
