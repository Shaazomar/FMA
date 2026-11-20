"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { date, id, money } from "@/lib/forms/fields";
import * as service from "./service";

export const allocateRoom = action(
  {
    schema: z.object({ applicationId: id, bedId: id, startDate: date, endDate: date, depositAmount: money }),
    permission: "allocations.write",
  },
  async (input, actor) => {
    const allocation = await service.allocateRoom(actor, input);
    return { redirect: `/bo/allocations/${allocation.id}` };
  },
);

export const cancelAllocation = action({ schema: z.object({ id }), permission: "allocations.write" }, async (input, actor) => {
  await service.cancelAllocation(actor, input.id);
  return "Allocation cancelled.";
});

export const endAllocation = action({ schema: z.object({ id, endDate: date }), permission: "allocations.write" }, async (input, actor) => {
  await service.endAllocation(actor, input.id, input.endDate);
  return "Allocation ended.";
});
