import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { backOffice } from "@/lib/backoffice";

const TABS = [
  ["General & App Form", ""],
  ["Users", "/users"],
  ["Invitations", "/invitations"],
  ["Roles", "/roles"],
  ["Integrations", "/integrations"],
  ["Audit log", "/audit"],
];

export default async function SettingsLayout({ children, params }: { children: ReactNode; params: Promise<{ area: string }> }) {
  const { area } = await backOffice(params);
  if (area !== "admin") notFound();
  return (
    <>
      <nav aria-label="Settings" className="mb-4 flex flex-wrap gap-1 border-b border-border">
        {TABS.map(([label, path]) => (
          <Link key={label} href={`/admin/settings${path}`} className="px-3 py-2 text-sm text-muted-foreground hover:text-[#10102F]">
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </>
  );
}
