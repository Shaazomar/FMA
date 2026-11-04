import { z } from "zod";
import { dateOnly, parseMoney } from "@/lib/format";

// Shared Zod building blocks for form input. Form values arrive as strings.
export const text = (max = 200) => z.string({ error: "This field is required." }).trim().min(1, "This field is required.").max(max);
export const optionalText = (max = 2000) => z.string().trim().max(max).optional();
export const email = z.string({ error: "Enter an email address." }).trim().toLowerCase().email("Enter a valid email address.");
export const id = z.string({ error: "Missing record." }).min(1).max(64);
export const password = z
  .string({ error: "Enter a password." })
  .min(10, "Use at least 10 characters.")
  .max(128, "Use at most 128 characters.");

export const money = z
  .string({ error: "Enter an amount." })
  .transform((value, ctx) => {
    const minor = parseMoney(value);
    if (minor === null) {
      ctx.addIssue({ code: "custom", message: "Enter an amount such as 650.00." });
      return z.NEVER;
    }
    return minor;
  });

const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(dateOnly(value).getTime());
export const date = z.string({ error: "Enter a date." }).refine(validDate, "Enter a valid date.").transform(dateOnly);
export const optionalDate = date.optional();
export const integer = (min: number, max: number) => z.coerce.number({ error: "Enter a number." }).int().min(min).max(max);
export const checkbox = z.preprocess((v) => v === "on" || v === "true", z.boolean());
export const stringList = z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(z.string()));
export const csvList = z
  .string()
  .optional()
  .transform((v) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean));
