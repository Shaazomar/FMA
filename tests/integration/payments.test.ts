import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/database/client";
import { addDays, addMonths, startOfMonth, todayIn } from "@/lib/format";
import { signSandboxPaymentEvent, WebhookSignatureError } from "@/lib/integrations/payments";
import { signSandboxEnvelopeEvent as signEnvelope } from "@/lib/integrations/esignature";
import { allocateRoom, endAllocation } from "@/modules/allocations/service";
import { cancelContract, handleEsignWebhook, reissueContract, sendContract, expireContracts } from "@/modules/contracts/service";
import { generateInvoices, handlePaymentWebhook, processOverdue, recordManualPayment, refundPayment, startCheckout, sendReminders, syncAccounting } from "@/modules/rent/service";
import { runDailyJobs } from "@/modules/jobs/service";
import { approvedApplication, makeWorld, resetDatabase, term } from "../helpers";

type World = Awaited<ReturnType<typeof makeWorld>>;
const today = () => todayIn("Europe/Berlin");

const paymentEvent = (eventId: string, providerRef: string, outcome: "succeeded" | "failed" | "expired" | "ignored" = "succeeded") => {
  const { rawBody, signature } = signSandboxPaymentEvent({ eventId, type: `test.${outcome}`, outcome, providerRef, message: outcome === "failed" ? "Card declined" : undefined });
  return [rawBody, new Headers({ "x-sandbox-signature": signature })] as const;
};

const envelopeEvent = (eventId: string, envelopeId: string, status: "VIEWED" | "SIGNED" | "SENT" | "CANCELLED") => {
  const { rawBody, signature } = signEnvelope({ eventId, type: status, envelopeId, status });
  return [rawBody, new Headers({ "x-sandbox-signature": signature })] as const;
};

async function signedTenancy(w: World) {
  const application = await approvedApplication(w.studentA.studentId!, w.propertyA.id);
  const { startDate, endDate } = term();
  const allocation = await allocateRoom(w.staffA, { applicationId: application.id, bedId: w.propertyA.rooms[0].beds[0].id, startDate, endDate, depositAmount: 0 });
  const contract = await db.contract.findFirstOrThrow({ where: { agreement: { allocationId: allocation.id } } });
  await sendContract(w.staffA, contract.id);
  const sent = await db.contract.findUniqueOrThrow({ where: { id: contract.id } });
  await handleEsignWebhook(...envelopeEvent("sign-1", sent.envelopeId!, "SIGNED"));
  return { allocation, contract: sent };
}

describe("sandbox in production", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("refuses simulated payments, signatures and webhooks unless explicitly allowed", async () => {
    await resetDatabase();
    const w = await makeWorld();
    const { contract } = await signedTenancy(w);
    const invoice = await db.invoice.findFirstOrThrow();
    const signed = await db.contract.findUniqueOrThrow({ where: { id: contract.id } });

    vi.stubEnv("NODE_ENV", "production");
    await expect(startCheckout(w.studentA, { invoiceId: invoice.id, amount: 100 })).rejects.toThrow(/not available/);
    await expect(handlePaymentWebhook(...paymentEvent("prod-1", "any"))).rejects.toBeInstanceOf(WebhookSignatureError);
    await expect(handleEsignWebhook(...envelopeEvent("prod-2", signed.envelopeId!, "SIGNED"))).rejects.toBeInstanceOf(WebhookSignatureError);

    vi.stubEnv("ALLOW_SANDBOX", "true");
    await expect(startCheckout(w.studentA, { invoiceId: invoice.id, amount: 100 })).resolves.toBeTruthy();
  });
});

describe("contract signing", () => {
  let w: World;
  beforeEach(async () => {
    await resetDatabase();
    w = await makeWorld();
  });

  it("activates the tenancy, stores the signed PDF and starts billing", async () => {
    const { allocation, contract } = await signedTenancy(w);
    expect((await db.contract.findUniqueOrThrow({ where: { id: contract.id } })).status).toBe("SIGNED");
    expect((await db.roomAllocation.findUniqueOrThrow({ where: { id: allocation.id } })).status).toBe("ACTIVE");
    expect((await db.student.findUniqueOrThrow({ where: { id: w.studentA.studentId! } })).status).toBe("ACTIVE");
    const document = await db.document.findFirstOrThrow({ where: { contractId: contract.id }, include: { versions: true } });
    expect(document.currentVersion).toBe(2);
    expect(document.versions.map((v) => v.storageKey)).toContain(`contracts/${contract.id}/signed.pdf`);
    expect(await db.rentSchedule.count()).toBe(1);
    expect(await db.invoice.count()).toBeGreaterThanOrEqual(1);
  });

  it("rejects a forged webhook and changes nothing", async () => {
    const application = await approvedApplication(w.studentA.studentId!, w.propertyA.id);
    const { startDate, endDate } = term();
    const allocation = await allocateRoom(w.staffA, { applicationId: application.id, bedId: w.propertyA.rooms[0].beds[0].id, startDate, endDate, depositAmount: 0 });
    const contract = await db.contract.findFirstOrThrow({ where: { agreement: { allocationId: allocation.id } } });
    await sendContract(w.staffA, contract.id);
    const sent = await db.contract.findUniqueOrThrow({ where: { id: contract.id } });
    const [raw] = envelopeEvent("forged", sent.envelopeId!, "SIGNED");
    await expect(handleEsignWebhook(raw, new Headers({ "x-sandbox-signature": "0".repeat(64) }))).rejects.toBeInstanceOf(WebhookSignatureError);
    expect((await db.contract.findUniqueOrThrow({ where: { id: contract.id } })).status).toBe("SENT");
  });

  it("ignores duplicates and out-of-order events", async () => {
    const { contract } = await signedTenancy(w);
    const invoices = await db.invoice.count();
    await handleEsignWebhook(...envelopeEvent("sign-1", contract.envelopeId!, "SIGNED"));
    await handleEsignWebhook(...envelopeEvent("late-view", contract.envelopeId!, "VIEWED"));
    expect((await db.contract.findUniqueOrThrow({ where: { id: contract.id } })).status).toBe("SIGNED");
    expect(await db.invoice.count()).toBe(invoices);
    expect(await db.document.count({ where: { contractId: contract.id } })).toBe(1);
  });

  it("cannot send twice, and a cancelled contract can be reissued", async () => {
    const application = await approvedApplication(w.studentA.studentId!, w.propertyA.id);
    const { startDate, endDate } = term();
    const allocation = await allocateRoom(w.staffA, { applicationId: application.id, bedId: w.propertyA.rooms[0].beds[0].id, startDate, endDate, depositAmount: 0 });
    const contract = await db.contract.findFirstOrThrow({ where: { agreement: { allocationId: allocation.id } } });
    const results = await Promise.allSettled([sendContract(w.staffA, contract.id), sendContract(w.staffA, contract.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await cancelContract(w.staffA, contract.id);
    const fresh = await reissueContract(w.staffA, contract.id);
    expect(fresh.status).toBe("DRAFT");
  });

  it("expires unsigned contracts", async () => {
    const application = await approvedApplication(w.studentA.studentId!, w.propertyA.id);
    const { startDate, endDate } = term();
    const allocation = await allocateRoom(w.staffA, { applicationId: application.id, bedId: w.propertyA.rooms[0].beds[0].id, startDate, endDate, depositAmount: 0 });
    const contract = await db.contract.findFirstOrThrow({ where: { agreement: { allocationId: allocation.id } } });
    await sendContract(w.staffA, contract.id);
    expect(await expireContracts(addDays(new Date(), 30))).toEqual({ expired: 1 });
  });
});

describe("rent generation", () => {
  let w: World;
  beforeEach(async () => {
    await resetDatabase();
    w = await makeWorld();
    await signedTenancy(w);
  });

  it("is idempotent across repeated and concurrent runs", async () => {
    const before = await db.invoice.count();
    await generateInvoices(today());
    await Promise.all([generateInvoices(today()), generateInvoices(today()), generateInvoices(today())]);
    expect(await db.invoice.count()).toBe(before);
  });

  it("invoices each month once, up to the lead-time horizon", async () => {
    const future = addMonths(startOfMonth(today()), 3);
    await generateInvoices(future);
    const invoices = await db.invoice.findMany({ orderBy: { periodStart: "asc" } });
    expect(new Set(invoices.map((i) => i.periodStart!.toISOString())).size).toBe(invoices.length);
    expect(invoices.length).toBeGreaterThanOrEqual(4);
    expect(invoices.every((i) => i.amount === 60000)).toBe(true);
    await generateInvoices(addMonths(future, 24));
    expect(await db.invoice.count()).toBe(6);
  });

  it("stops billing when a tenancy ends", async () => {
    const allocation = await db.roomAllocation.findFirstOrThrow();
    await endAllocation(w.staffA, allocation.id, addDays(allocation.startDate, 20));
    const before = await db.invoice.count();
    await generateInvoices(addMonths(today(), 5));
    expect(await db.invoice.count()).toBe(before);
    expect((await db.student.findUniqueOrThrow({ where: { id: w.studentA.studentId! } })).status).toBe("FORMER");
  });

  it("marks overdue and sends each reminder once", async () => {
    const invoice = await db.invoice.findFirstOrThrow();
    await db.invoice.update({ where: { id: invoice.id }, data: { dueDate: addDays(today(), -3) } });
    const reminders = () => db.notification.count({ where: { dedupeKey: { startsWith: `overdue:${invoice.id}:` }, channel: "IN_APP" } });
    await processOverdue(today());
    await processOverdue(today());
    expect((await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe("OVERDUE");
    expect(await reminders()).toBe(1);
    await processOverdue(addDays(today(), 5));
    expect(await reminders()).toBe(2);
  });

  it("does not overdue a paid invoice", async () => {
    const invoice = await db.invoice.findFirstOrThrow();
    await recordManualPayment(w.staffA, { invoiceId: invoice.id, amount: 60000, method: "BANK_TRANSFER", paidAt: new Date() });
    await db.invoice.update({ where: { id: invoice.id }, data: { dueDate: addDays(today(), -3) } });
    await processOverdue(today());
    expect((await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe("PAID");
  });

  it("runs the daily jobs once per day", async () => {
    const first = await runDailyJobs();
    expect(first.every((r) => !("failed" in r))).toBe(true);
    const second = await runDailyJobs();
    expect(second.every((r) => "skipped" in r)).toBe(true);
  });
});

describe("payments", () => {
  let w: World;
  let invoiceId: string;
  beforeEach(async () => {
    await resetDatabase();
    w = await makeWorld();
    await signedTenancy(w);
    invoiceId = (await db.invoice.findFirstOrThrow()).id;
  });

  const seen = new Set<string>();
  const checkout = async (amount = 60000) => {
    await startCheckout(w.studentA, { invoiceId, amount });
    const { providerRef } = await db.paymentTransaction.findFirstOrThrow({ where: { providerRef: { notIn: [...seen] } } });
    seen.add(providerRef);
    return providerRef;
  };

  it("does not record anything when checkout starts", async () => {
    await checkout();
    expect(await db.payment.count()).toBe(0);
    expect((await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } })).amountPaid).toBe(0);
  });

  it("settles on a verified webhook and issues a receipt", async () => {
    const ref = await checkout();
    await handlePaymentWebhook(...paymentEvent("evt_1", ref));
    const invoice = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(invoice).toMatchObject({ status: "PAID", amountPaid: 60000 });
    const payment = await db.payment.findFirstOrThrow();
    expect(payment.receiptNumber).toMatch(/^RCT-/);
    expect(await db.document.count({ where: { paymentId: payment.id, category: "PAYMENT_RECEIPT" } })).toBe(1);
    expect(await db.notification.count({ where: { type: "payment.received", channel: "IN_APP" } })).toBe(1);
  });

  it("rejects an unsigned or tampered webhook", async () => {
    const ref = await checkout();
    const [raw, headers] = paymentEvent("evt_2", ref);
    await expect(handlePaymentWebhook(raw, new Headers())).rejects.toBeInstanceOf(WebhookSignatureError);
    await expect(handlePaymentWebhook(raw.replace("evt_2", "evt_3"), headers)).rejects.toBeInstanceOf(WebhookSignatureError);
    expect(await db.payment.count()).toBe(0);
    expect(await db.webhookEvent.count({ where: { provider: "sandbox" } })).toBe(0);
  });

  it("processes a replayed webhook once", async () => {
    const ref = await checkout();
    await handlePaymentWebhook(...paymentEvent("evt_dup", ref));
    await handlePaymentWebhook(...paymentEvent("evt_dup", ref));
    expect(await db.payment.count()).toBe(1);
  });

  it("settles once when different events for one payment arrive concurrently", async () => {
    const ref = await checkout();
    await Promise.all(Array.from({ length: 8 }, (_, i) => handlePaymentWebhook(...paymentEvent(`evt_${i}`, ref))));
    expect(await db.payment.count()).toBe(1);
    expect((await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } })).amountPaid).toBe(60000);
  });

  it("settles once when the same event arrives concurrently", async () => {
    const ref = await checkout();
    await Promise.all(Array.from({ length: 8 }, () => handlePaymentWebhook(...paymentEvent("evt_same", ref))));
    expect(await db.payment.count()).toBe(1);
  });

  it("tracks partial payments through to paid", async () => {
    await handlePaymentWebhook(...paymentEvent("p1", await checkout(20000)));
    let invoice = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(invoice.amountPaid).toBe(20000);
    expect(["PARTIALLY_PAID", "OVERDUE"]).toContain(invoice.status);
    await handlePaymentWebhook(...paymentEvent("p2", await checkout(40000)));
    invoice = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(invoice).toMatchObject({ status: "PAID", amountPaid: 60000 });
  });

  it("blocks paying more than the balance", async () => {
    await expect(startCheckout(w.studentA, { invoiceId, amount: 60001 })).rejects.toThrow(/outstanding/);
    await expect(startCheckout(w.studentA, { invoiceId, amount: 0 })).rejects.toThrow();
    await expect(recordManualPayment(w.staffA, { invoiceId, amount: 60001, method: "CASH", paidAt: new Date() })).rejects.toThrow(/outstanding/);
  });

  it("records money from two open checkouts and flags the overpayment", async () => {
    const one = await checkout();
    const two = await checkout();
    await handlePaymentWebhook(...paymentEvent("o1", one));
    await handlePaymentWebhook(...paymentEvent("o2", two));
    expect(await db.payment.count()).toBe(2);
    expect((await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } })).amountPaid).toBe(60000);
    expect(await db.notification.count({ where: { type: "payment.overpaid", channel: "IN_APP" } })).toBeGreaterThan(0);
  });

  it("handles failed and expired payments without recording money", async () => {
    await handlePaymentWebhook(...paymentEvent("f1", await checkout(), "failed"));
    const invoice = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(["FAILED", "OVERDUE"]).toContain(invoice.status);
    expect(await db.payment.count()).toBe(0);
    expect(await db.notification.count({ where: { type: "payment.failed", channel: "IN_APP" } })).toBe(1);
    const ref = await checkout();
    await handlePaymentWebhook(...paymentEvent("e1", ref, "expired"));
    expect((await db.paymentTransaction.findFirstOrThrow({ where: { providerRef: ref } })).status).toBe("EXPIRED");
    await handlePaymentWebhook(...paymentEvent("i1", ref, "ignored"));
    expect((await db.webhookEvent.findFirstOrThrow({ where: { eventId: "i1" } })).status).toBe("IGNORED");
  });

  it("serializes concurrent manual payments", async () => {
    const results = await Promise.allSettled([
      recordManualPayment(w.staffA, { invoiceId, amount: 40000, method: "CASH", paidAt: new Date() }),
      recordManualPayment(w.staffA, { invoiceId, amount: 40000, method: "CASH", paidAt: new Date() }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } })).amountPaid).toBe(40000);
  });

  it("refunds once and restores the balance", async () => {
    await handlePaymentWebhook(...paymentEvent("r1", await checkout()));
    const payment = await db.payment.findFirstOrThrow();
    const results = await Promise.allSettled([refundPayment(w.admin, payment.id), refundPayment(w.admin, payment.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const invoice = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(invoice.amountPaid).toBe(0);
    expect(["REFUNDED", "OVERDUE"]).toContain(invoice.status);
  });

  it("refuses card payments entered by hand", async () => {
    await expect(recordManualPayment(w.staffA, { invoiceId, amount: 100, method: "CARD", paidAt: new Date() })).rejects.toThrow(/automatically/);
  });

  it("marks records as synced to accounting exactly once", async () => {
    await handlePaymentWebhook(...paymentEvent("a1", await checkout()));
    expect((await syncAccounting(w.admin)).payments).toBe(1);
    expect((await syncAccounting(w.admin)).payments).toBe(0);
  });

  it("deduplicates manual reminders per day", async () => {
    await sendReminders(w.staffA, [invoiceId]);
    await sendReminders(w.staffA, [invoiceId]);
    expect(await db.notification.count({ where: { type: "invoice.reminder", channel: "IN_APP" } })).toBe(1);
    await sendReminders(w.staffB, [invoiceId]);
    expect(await db.notification.count({ where: { type: "invoice.reminder", channel: "IN_APP" } })).toBe(1);
  });
});
