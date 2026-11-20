"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { checkbox, date, id, money, optionalText, text } from "@/lib/forms/fields";
import { IMAGE_TYPES, storeUpload } from "@/lib/uploads";
import { RoomStatus } from "@/generated/prisma/enums";
import * as service from "./service";

function parseInventory(raw?: string): service.InventoryItem[] {
  if (!raw?.trim()) return [];
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [item, condition = "Good", qty = "1", notes] = line.split("|").map((s) => s.trim());
      return { item, condition, quantity: Math.max(1, Number(qty) || 1), notes };
    });
}

const optionalMoney = z
  .string()
  .optional()
  .transform((v) => {
    if (!v || !v.trim()) return 0;
    const parsed = money.safeParse(v);
    return parsed.success ? parsed.data : 0;
  });

export const submitCheckIn = action(
  {
    schema: z.object({
      allocationId: id,
      checkInDate: date,
      roomCondition: text(1000),
      inventoryText: optionalText(4000),
      depositConfirmed: checkbox,
      signedDocsVerified: checkbox,
      notes: optionalText(2000),
    }),
    permission: "checkin.write",
  },
  async (input, actor, form) => {
    let photoStorageKey: string | undefined;
    const file = form.get("file");
    if (file instanceof File && file.size > 0) {
      const stored = await storeUpload(file, `checkin/${input.allocationId}`, IMAGE_TYPES, actor.userId);
      photoStorageKey = stored.storageKey;
    }
    await service.createCheckIn(actor, {
      allocationId: input.allocationId,
      checkInDate: input.checkInDate,
      roomCondition: input.roomCondition,
      inventory: parseInventory(input.inventoryText),
      depositConfirmed: input.depositConfirmed,
      signedDocsVerified: input.signedDocsVerified,
      notes: input.notes,
      photoStorageKey,
    });
    return "Check-in completed.";
  },
);

export const submitCheckOut = action(
  {
    schema: z.object({
      allocationId: id,
      checkOutDate: date,
      roomInspection: text(1000),
      inventoryText: optionalText(4000),
      damages: optionalText(2000),
      damageCost: optionalMoney,
      cleaningVerified: checkbox,
      cleaningNotes: optionalText(1000),
      depositDeductions: optionalMoney,
      roomStatusAfter: z.enum(RoomStatus).default(RoomStatus.AVAILABLE),
      settlementNotes: optionalText(1000),
    }),
    permission: "checkin.write",
  },
  async (input, actor, form) => {
    let photoStorageKey: string | undefined;
    const file = form.get("file");
    if (file instanceof File && file.size > 0) {
      const stored = await storeUpload(file, `checkout/${input.allocationId}`, IMAGE_TYPES, actor.userId);
      photoStorageKey = stored.storageKey;
    }
    await service.createCheckOut(actor, {
      allocationId: input.allocationId,
      checkOutDate: input.checkOutDate,
      roomInspection: input.roomInspection,
      inventoryVerification: parseInventory(input.inventoryText),
      damages: input.damages,
      damageCost: input.damageCost,
      cleaningVerified: input.cleaningVerified,
      cleaningNotes: input.cleaningNotes,
      depositDeductions: input.depositDeductions,
      roomStatusAfter: input.roomStatusAfter,
      settlementNotes: input.settlementNotes,
      photoStorageKey,
    });
    return "Check-out & deposit settlement completed. Room availability updated.";
  },
);
