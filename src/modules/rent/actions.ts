"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { date, id, integer, money, optionalText, stringList } from "@/lib/forms/fields";
import { PaymentMethod } from "@/generated/prisma/enums";
import * as service from "./service";

export const generateInvoices = action({ schema: z.object({}), permission: "rent.write" }, async (_input, actor) => {
  const { created } = await service.runInvoiceGeneration(actor);
  return created === 0 ? "All invoices are already up to date." : `${created} ${created === 1 ? "invoice" : "invoices"} generated.`;
});

export const recordPayment = action(
  { schema: z.object({ invoiceId: id, amount: money, method: z.enum(PaymentMethod), reference: optionalText(120), paidAt: date }), permission: "rent.write" },
  async (input, actor) => {
    await service.recordManualPayment(actor, input);
    return "Payment recorded.";
  },
);

export const refundPayment = action({ schema: z.object({ id }), permission: "payments.refund" }, async (input, actor) => {
  await service.refundPayment(actor, input.id);
  return "Payment refunded.";
});

export const sendReminders = action({ schema: z.object({ ids: stringList }), permission: "rent.write" }, async (input, actor) => {
  const count = await service.sendReminders(actor, input.ids);
  return `${count} ${count === 1 ? "reminder" : "reminders"} sent.`;
});

export const updateSchedule = action({ schema: z.object({ id, monthlyAmount: money, dueDay: integer(1, 28) }), permission: "rent.write" }, async ({ id: scheduleId, ...input }, actor) => {
  await service.updateSchedule(actor, scheduleId, input);
  return "Schedule updated.";
});

export const payOnline = action({ schema: z.object({ invoiceId: id, amount: money }), permission: "payments.pay" }, async (input, actor) => {
  const { url } = await service.startCheckout(actor, input);
  return { redirect: url };
});

export const syncAccounting = action({ schema: z.object({}), permission: "settings.manage" }, async (_input, actor) => {
  const result = await service.syncAccounting(actor);
  return `Synced ${result.invoices} invoices and ${result.payments} payments (${result.provider}).`;
});
