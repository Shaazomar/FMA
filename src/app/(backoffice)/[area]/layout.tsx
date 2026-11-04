import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { backOffice } from "@/lib/backoffice";

export default async function BackOfficeLayout({ children, params }: { children: ReactNode; params: Promise<{ area: string }> }) {
  const { actor } = await backOffice(params);
  return <AppShell actor={actor}>{children}</AppShell>;
}
