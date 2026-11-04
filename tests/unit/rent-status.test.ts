import { describe, expect, it } from "vitest";
import { dateOnly, parseMoney, zonedDateTime } from "@/lib/format";
import { billingPeriods, computeInvoiceStatus, dueDateFor, outstanding } from "@/modules/rent/status";

const today = dateOnly("2026-03-15");
const future = dateOnly("2026-04-01");
const past = dateOnly("2026-03-01");

describe("computeInvoiceStatus", () => {
  it("is PAID when the balance is cleared, even if past due", () => {
    expect(computeInvoiceStatus({ amount: 100, amountPaid: 100, dueDate: past }, today)).toBe("PAID");
  });
  it("is OVERDUE past the due date, including when partly paid", () => {
    expect(computeInvoiceStatus({ amount: 100, amountPaid: 0, dueDate: past }, today)).toBe("OVERDUE");
    expect(computeInvoiceStatus({ amount: 100, amountPaid: 40, dueDate: past }, today)).toBe("OVERDUE");
  });
  it("is not overdue on the due date itself", () => {
    expect(computeInvoiceStatus({ amount: 100, amountPaid: 0, dueDate: today }, today)).toBe("PENDING");
  });
  it("distinguishes partial, failed and refunded before the due date", () => {
    expect(computeInvoiceStatus({ amount: 100, amountPaid: 40, dueDate: future }, today)).toBe("PARTIALLY_PAID");
    expect(computeInvoiceStatus({ amount: 100, amountPaid: 0, dueDate: future, lastAttemptFailed: true }, today)).toBe("FAILED");
    expect(computeInvoiceStatus({ amount: 100, amountPaid: 0, dueDate: future, hasRefund: true }, today)).toBe("REFUNDED");
  });
});

describe("billing periods", () => {
  it("covers every calendar month touched by the term", () => {
    const periods = billingPeriods(dateOnly("2026-01-15"), dateOnly("2026-03-15"));
    expect(periods.map((p) => p.periodStart.toISOString().slice(0, 7))).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(periods[1].periodEnd.toISOString().slice(0, 10)).toBe("2026-02-28");
  });
  it("does not add a month when the term ends on a month boundary", () => {
    expect(billingPeriods(dateOnly("2026-01-01"), dateOnly("2026-03-01"))).toHaveLength(2);
  });
  it("never sets a due date before the agreement starts", () => {
    expect(dueDateFor(dateOnly("2026-01-01"), 1, dateOnly("2026-01-15"))).toEqual(dateOnly("2026-01-15"));
    expect(dueDateFor(dateOnly("2026-02-01"), 5, dateOnly("2026-01-15"))).toEqual(dateOnly("2026-02-05"));
  });
});

describe("business time zone", () => {
  it("reads wall-clock input in the configured zone, across daylight saving", () => {
    expect(zonedDateTime("2026-01-15T09:00", "Europe/Berlin").toISOString()).toBe("2026-01-15T08:00:00.000Z");
    expect(zonedDateTime("2026-07-15T09:00", "Europe/Berlin").toISOString()).toBe("2026-07-15T07:00:00.000Z");
    expect(zonedDateTime("2026-07-15T09:00", "UTC").toISOString()).toBe("2026-07-15T09:00:00.000Z");
    expect(zonedDateTime("2026-07-15T09:00", "America/New_York").toISOString()).toBe("2026-07-15T13:00:00.000Z");
  });
});

describe("money", () => {
  it("parses decimal input to exact minor units", () => {
    expect(parseMoney("650")).toBe(65000);
    expect(parseMoney("650.5")).toBe(65050);
    expect(parseMoney("0.07")).toBe(7);
    expect(parseMoney("1,250.99")).toBe(125099);
    expect(parseMoney("19.99")).toBe(1999);
  });
  it("rejects invalid input", () => {
    for (const bad of ["abc", "-5", "1.234", ""]) expect(parseMoney(bad)).toBeNull();
  });
  it("never reports a negative balance", () => {
    expect(outstanding({ amount: 100, amountPaid: 150 })).toBe(0);
  });
});
