"use server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { action } from "@/lib/forms/action";
import { db } from "@/lib/database/client";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { getESignature, signSandboxEnvelopeEvent } from "@/lib/integrations/esignature";
import { getPaymentGateway, signSandboxPaymentEvent } from "@/lib/integrations/payments";
import { handleEsignWebhook } from "@/modules/contracts/service";
import { handlePaymentWebhook } from "@/modules/rent/service";

// Simulated provider callbacks. They refuse to run when a live adapter is
// active, and the events go through the same verified webhook code path.
export const sandboxCheckout = action({ schema: z.object({ ref: z.string().max(100), outcome: z.enum(["succeeded", "failed"]) }) }, async (input, actor) => {
  if (getPaymentGateway().key !== "SANDBOX") throw new ForbiddenError();
  const transaction = await db.paymentTransaction.findFirst({ where: { provider: "SANDBOX", providerRef: input.ref, initiatedById: actor.userId }, include: { invoice: true } });
  if (!transaction) throw new NotFoundError();
  const { rawBody, signature } = signSandboxPaymentEvent({
    eventId: `sbx_evt_${randomUUID()}`,
    type: `sandbox.checkout.${input.outcome}`,
    outcome: input.outcome,
    providerRef: input.ref,
    message: input.outcome === "failed" ? "Sandbox card declined." : undefined,
  });
  await handlePaymentWebhook(rawBody, new Headers({ "x-sandbox-signature": signature }));
  return { redirect: `/student/payments/${transaction.invoiceId}?checkout=returned` };
});

export const sandboxSign = action({ schema: z.object({ envelopeId: z.string().max(100), status: z.enum(["VIEWED", "SIGNED"]) }) }, async (input, actor) => {
  if (getESignature().key !== "sandbox") throw new ForbiddenError();
  const contract = await db.contract.findFirst({ where: { envelopeId: input.envelopeId, studentId: actor.studentId ?? "__none__" } });
  if (!contract) throw new NotFoundError();
  const { rawBody, signature } = signSandboxEnvelopeEvent({ eventId: `sbx_env_evt_${randomUUID()}`, type: `sandbox.${input.status}`, envelopeId: input.envelopeId, status: input.status });
  await handleEsignWebhook(rawBody, new Headers({ "x-sandbox-signature": signature }));
  return { redirect: "/student/agreement" };
});
