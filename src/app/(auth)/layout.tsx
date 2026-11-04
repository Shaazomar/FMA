import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getActor } from "@/lib/auth/session";
import { ROLE_HOME } from "@/lib/permissions/actor";

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const actor = await getActor();
  if (actor) redirect(ROLE_HOME[actor.role]);
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <p className="mb-6 text-sm font-semibold tracking-tight text-primary">Student Accommodation</p>
      <div className="w-full max-w-sm rounded-lg border border-border bg-card p-6 shadow-[0_1px_2px_rgba(18,38,74,0.04)]">{children}</div>
    </main>
  );
}
