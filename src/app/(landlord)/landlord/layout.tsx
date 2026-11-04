import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { requireActor } from "@/lib/auth/session";

export default async function Layout({ children }: { children: ReactNode }) {
  return <AppShell actor={await requireActor("LANDLORD")}>{children}</AppShell>;
}
