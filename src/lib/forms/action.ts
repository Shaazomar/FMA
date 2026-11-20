import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getActor } from "@/lib/auth/session";
import { DomainError, pgConstraint } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { can, type Actor } from "@/lib/permissions/actor";
import type { Permission } from "@/lib/permissions/matrix";
import type { ActionState } from "./state";

export function formToObject(formData: FormData) {
  const out: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    if (key.startsWith("$ACTION")) continue;
    const values = formData.getAll(key).filter((v) => typeof v === "string" && v !== "");
    if (values.length === 1 && !key.endsWith("[]")) out[key] = values[0];
    else if (values.length > 0 || key.endsWith("[]")) out[key.replace(/\[\]$/, "")] = values;
  }
  return out;
}

type Result = void | string | { message?: string; redirect?: string };

const FRIENDLY: Record<string, string> = {
  allocation_no_bed_overlap: "That bed is already allocated for an overlapping period.",
  allocation_no_student_overlap: "That student already has an allocation for an overlapping period.",
  invoice_amounts: "That amount is more than the invoice allows.",
  deposit_amounts: "Deposit amounts cannot be negative.",
  checkout_amounts: "Deduction and refund amounts cannot be negative.",
};

function toState(error: unknown): ActionState {
  if (error instanceof DomainError) return { ok: false, message: error.message, fieldErrors: error.fieldErrors };
  const constraint = pgConstraint(error);
  if (constraint) return { ok: false, message: FRIENDLY[constraint] };
  logger.error("Unhandled action error", { error });
  return { ok: false, message: "Something went wrong. Please try again." };
}

// Every authenticated back-office mutation goes through here: session, permission,
// input validation, error mapping. The actor comes from the session, never the form.
export function action<S extends z.ZodType>(
  options: { schema: S; permission?: Permission },
  handler: (input: z.output<S>, actor: Actor, formData: FormData) => Promise<Result>,
) {
  return async (_previous: ActionState, formData: FormData): Promise<ActionState> => {
    const actor = await getActor();
    if (!actor) redirect("/login");
    if (options.permission && !can(actor, options.permission)) {
      return { ok: false, message: "You do not have permission to do that." };
    }
    const area = actor.role === "ADMIN" ? "admin" : "manager";
    return run(options.schema, formData, (input) => handler(input, actor, formData), (path) => path.replace(/^\/bo\//, `/${area}/`));
  };
}

// For pages with no session: login, public application, token-based student/landlord portals.
export function publicAction<S extends z.ZodType>(schema: S, handler: (input: z.output<S>, formData: FormData) => Promise<Result>) {
  return (_previous: ActionState, formData: FormData) => run(schema, formData, (input) => handler(input, formData));
}

async function run<S extends z.ZodType>(
  schema: S,
  formData: FormData,
  execute: (input: z.output<S>) => Promise<Result>,
  resolvePath: (path: string) => string = (path) => path,
) {
  const parsed = schema.safeParse(formToObject(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[issue.path.join(".")] ??= issue.message;
    return { ok: false, message: "Please check the highlighted fields.", fieldErrors } satisfies ActionState;
  }
  let result: Result;
  try {
    result = await execute(parsed.data);
  } catch (error) {
    return toState(error);
  }
  revalidatePath("/", "layout");
  const outcome = typeof result === "string" ? { message: result } : (result ?? {});
  if (outcome.redirect) redirect(resolvePath(outcome.redirect));
  return { ok: true, message: outcome.message } satisfies ActionState;
}
