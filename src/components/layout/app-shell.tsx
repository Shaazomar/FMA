import Link from "next/link";
import type { ReactNode } from "react";
import { Bell, Plus, Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { titleCase } from "@/lib/format";
import type { Actor } from "@/lib/permissions/actor";
import { getSettings } from "@/lib/settings";
import { logout } from "@/modules/auth/actions";
import { unreadCount } from "@/modules/notifications/service";
import { integrationStatuses } from "@/lib/integrations/registry";
import { MobileNav, Sidebar } from "./sidebar";
import { QuickActions } from "./quick-actions";

const NOTIFICATIONS: Record<Actor["role"], string> = {
  ADMIN: "/admin/notifications",
  STAFF: "/staff/notifications",
  LANDLORD: "/landlord/notifications",
  STUDENT: "/student/notifications",
  CLEANER: "/cleaner/notifications",
};

export async function AppShell({ actor, children }: { actor: Actor; children: ReactNode }) {
  const [settings, unread] = await Promise.all([getSettings(), unreadCount(actor)]);
  const area = actor.role === "ADMIN" ? "admin" : actor.role === "STAFF" ? "staff" : null;
  const sandboxed = integrationStatuses().filter((i) => i.mode === "sandbox" && ["stripe", "docusign"].includes(i.key));
  return (
    <div className="flex min-h-screen">
      <Sidebar role={actor.role} organization={settings.organizationName} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-card px-3 sm:px-5">
          <MobileNav role={actor.role} organization={settings.organizationName} />
          {area && (
            <form action={`/${area}/search`} className="relative hidden max-w-sm flex-1 sm:block">
              <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" aria-hidden />
              <Input name="q" aria-label="Search" placeholder="Search students, properties, invoices" className="h-9 pl-8" />
            </form>
          )}
          <div className="ml-auto flex items-center gap-1.5">
            {area && <QuickActions area={area} icon={<Plus className="size-4" aria-hidden />} />}
            <Link href={NOTIFICATIONS[actor.role]} aria-label={`Notifications, ${unread} unread`} className={buttonVariants({ variant: "ghost", size: "icon", className: "relative" })}>
              <Bell className="size-5" aria-hidden />
              {unread > 0 && <span className="tabular absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">{unread > 99 ? "99+" : unread}</span>}
            </Link>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" className="h-9 gap-2 px-1.5" />}>
                <span className="flex size-7 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-primary" aria-hidden>{actor.name.slice(0, 1).toUpperCase()}</span>
                <span className="hidden text-left leading-tight sm:block">
                  <span className="block text-xs font-medium">{actor.name}</span>
                  <span className="block text-[11px] text-muted-foreground">{titleCase(actor.role)}</span>
                </span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    <span className="block truncate">{actor.email}</span>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem render={<Link href={actor.role === "STUDENT" ? "/student/profile" : "/account"} />}>Account</DropdownMenuItem>
                <form action={logout}>
                  <DropdownMenuItem nativeButton render={<button type="submit" className="w-full" />}>Sign out</DropdownMenuItem>
                </form>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        {sandboxed.length > 0 && area && (
          <p className="border-b border-warning/20 bg-warning-soft px-5 py-1.5 text-xs text-warning">
            Sandbox mode: {sandboxed.map((s) => s.name).join(" and ")} are simulated. No real payments or signatures occur.
          </p>
        )}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
