"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { RoleName } from "@/generated/prisma/enums";
import { backOfficeNav } from "./nav";

function Links({ role, permissions, onNavigate }: { role: RoleName; permissions: string[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const perms = new Set(permissions);
  const items = backOfficeNav(role).filter((item) => !item.permission || perms.has(item.permission));
  return (
    <nav aria-label="Main" className="flex-1 space-y-0.5 overflow-y-auto p-3">
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
              active
                ? "bg-brand font-medium text-white shadow-sm"
                : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-white",
            )}
          >
            <item.icon className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function Brand({ name }: { name: string }) {
  return (
    <div className="flex h-16 items-center gap-2.5 border-b border-sidebar-border px-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/fma-logo.svg" alt={name} className="size-8 shrink-0 rounded-lg" />
      <div className="min-w-0">
        <span className="block truncate text-sm font-semibold text-white">{name}</span>
        <span className="block truncate text-[10px] tracking-wide text-sidebar-foreground/75">THE RIGHT PROVIDER</span>
      </div>
    </div>
  );
}

export function Sidebar({ role, permissions, organization }: { role: RoleName; permissions: string[]; organization: string }) {
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-sidebar lg:flex">
      <Brand name={organization} />
      <Links role={role} permissions={permissions} />
    </aside>
  );
}

export function MobileNav({ role, permissions, organization }: { role: RoleName; permissions: string[]; organization: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation" onClick={() => setOpen(true)}>
        <Menu className="size-5" />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="flex w-64 flex-col gap-0 border-0 bg-sidebar p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <Brand name={organization} />
          <Links role={role} permissions={permissions} onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </>
  );
}
