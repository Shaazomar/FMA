import {
  BarChart3,
  BedDouble,
  Building2,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FileSignature,
  Home,
  KeyRound,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { RoleName } from "@/generated/prisma/enums";
import type { Permission } from "@/lib/permissions/matrix";

export type NavItem = { label: string; href: string; icon: LucideIcon; permission?: Permission };

// Exact 14-item navigation specified in PDF Section 16.
export function backOfficeNav(role: RoleName): NavItem[] {
  const area = role === "ADMIN" ? "admin" : "manager";
  const items: NavItem[] = [
    { label: "Dashboard", href: `/${area}/dashboard`, icon: LayoutDashboard },
    { label: "Applications", href: `/${area}/applications`, icon: ClipboardList, permission: "applications.read" },
    { label: "Students", href: `/${area}/students`, icon: Users, permission: "students.read" },
    { label: "Properties", href: `/${area}/properties`, icon: Building2, permission: "properties.read" },
    { label: "Rooms & Beds", href: `/${area}/rooms`, icon: BedDouble, permission: "properties.read" },
    { label: "Landlords", href: `/${area}/landlords`, icon: KeyRound, permission: "landlords.read" },
    { label: "Rent & Payments", href: `/${area}/rent`, icon: CreditCard, permission: "rent.read" },
    { label: "Cleaning", href: `/${area}/cleaning`, icon: Sparkles, permission: "cleaning.read" },
    { label: "Maintenance", href: `/${area}/maintenance`, icon: Wrench, permission: "maintenance.read" },
    { label: "Documents & E-Sign", href: `/${area}/documents`, icon: FileSignature, permission: "documents.read" },
    { label: "Check-in / Check-out", href: `/${area}/check-in-out`, icon: ClipboardCheck, permission: "checkin.read" },
    { label: "Reports", href: `/${area}/reports`, icon: BarChart3, permission: "reports.read" },
  ];
  if (role === "ADMIN") {
    items.push(
      { label: "Managers & Permissions", href: "/admin/managers", icon: ShieldCheck },
      { label: "Settings", href: "/admin/settings", icon: Settings },
    );
  }
  return items;
}

export const homeIcon = Home;
