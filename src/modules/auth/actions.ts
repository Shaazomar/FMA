"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { loadActor } from "@/lib/auth/actor";
import { clientIp, createSession, destroySession, getPendingAdmin, requestMeta, setSessionCookie } from "@/lib/auth/session";
import { action, publicAction } from "@/lib/forms/action";
import { email, password, text } from "@/lib/forms/fields";
import { ROLE_HOME } from "@/lib/permissions/actor";
import { acceptInvitation } from "@/modules/invitations/service";
import { RoleName } from "@/generated/prisma/enums";
import { verifyAdminAccess } from "./admin-access";
import { authenticate, changePassword, requestPasswordReset, resetPassword } from "./service";

// Admins get a short-lived session that grants nothing until the access code
// is verified on the next screen.
async function signIn(userId: string) {
  const actor = await loadActor(userId);
  if (actor?.role === RoleName.ADMIN) {
    await createSession(userId, "admin-pending");
    return "/admin-access";
  }
  await createSession(userId);
  return actor ? ROLE_HOME[actor.role] : "/login";
}

export const login = publicAction(z.object({ email, password: z.string().min(1, "Enter your password.").max(128) }), async (input) => {
  const userId = await authenticate(input.email, input.password, await clientIp());
  return { redirect: await signIn(userId) };
});

export const submitAdminAccessCode = publicAction(z.object({ code: z.string().min(1, "Enter the access code.").max(200) }), async (input) => {
  const pending = await getPendingAdmin();
  if (!pending) return { redirect: "/login" };
  const meta = await requestMeta();
  const issued = await verifyAdminAccess({ sessionId: pending.sessionId, code: input.code, ipAddress: meta.ipAddress, userAgent: meta.userAgent });
  await setSessionCookie(issued.token, issued.maxAgeSeconds);
  return { redirect: ROLE_HOME.ADMIN };
});

export const acceptInvite = publicAction(
  z
    .object({ token: text(200), password, confirm: z.string().max(128) })
    .refine((v) => v.password === v.confirm, { message: "The passwords do not match.", path: ["confirm"] }),
  async (input) => {
    const userId = await acceptInvitation(input.token, input.password, await clientIp());
    await destroySession();
    return { redirect: await signIn(userId) };
  },
);

export const forgotPassword = publicAction(z.object({ email }), async (input) => {
  await requestPasswordReset(input.email, await clientIp());
  return "If that address has an active account, a reset link is on its way.";
});

export const setNewPassword = publicAction(z.object({ token: text(200), password }), async (input) => {
  await resetPassword(input.token, input.password);
  return { redirect: "/login?reset=1" };
});

export const updatePassword = action({ schema: z.object({ current: z.string().min(1).max(128), next: password }) }, async (input, actor) => {
  await changePassword(actor.userId, input.current, input.next);
  await destroySession();
  return { redirect: "/login?reset=1" };
});

// Also ends a session that is still waiting for the admin access code.
export async function logout() {
  await destroySession();
  redirect("/login");
}
