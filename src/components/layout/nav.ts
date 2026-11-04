import {
  BarChart3, Bell, BedDouble, Building2, ClipboardList, CreditCard, DoorOpen, FileSignature, FileText, FolderOpen, History, Home, KeyRound, LayoutDashboard, ListChecks, Search, Settings, Sparkles, UserRound, Users, Wrench, type LucideIcon,
} from "lucide-react";
import type { RoleName } from "@/generated/prisma/enums";

export type NavItem = { label: string; href: string; icon: LucideIcon };

const backOffice = (area: string, admin: boolean): NavItem[] => [
  { label: "Dashboard", href: `/${area}/dashboard`, icon: LayoutDashboard },
  { label: "Students", href: `/${area}/students`, icon: Users },
  { label: "Applications", href: `/${area}/applications`, icon: ClipboardList },
  { label: "Properties", href: `/${area}/properties`, icon: Building2 },
  { label: "Rooms", href: `/${area}/rooms`, icon: DoorOpen },
  { label: "Landlords", href: `/${area}/landlords`, icon: KeyRound },
  { label: "Allocations", href: `/${area}/allocations`, icon: BedDouble },
  { label: "Contracts", href: `/${area}/contracts`, icon: FileSignature },
  { label: "Rent & Payments", href: `/${area}/rent`, icon: CreditCard },
  { label: "Cleaning", href: `/${area}/cleaning`, icon: Sparkles },
  { label: "Maintenance", href: `/${area}/maintenance`, icon: Wrench },
  { label: "Documents", href: `/${area}/documents`, icon: FolderOpen },
  { label: "Reports", href: `/${area}/reports`, icon: BarChart3 },
  { label: "Notifications", href: `/${area}/notifications`, icon: Bell },
  ...(admin ? [{ label: "Settings", href: "/admin/settings", icon: Settings }] : []),
];

export const NAV: Record<RoleName, NavItem[]> = {
  ADMIN: backOffice("admin", true),
  STAFF: backOffice("staff", false),
  LANDLORD: [
    { label: "Dashboard", href: "/landlord/dashboard", icon: LayoutDashboard },
    { label: "Properties", href: "/landlord/properties", icon: Building2 },
    { label: "Agreements", href: "/landlord/agreements", icon: FileSignature },
    { label: "Financials", href: "/landlord/finance", icon: BarChart3 },
    { label: "Maintenance", href: "/landlord/maintenance", icon: Wrench },
    { label: "Documents", href: "/landlord/documents", icon: FolderOpen },
    { label: "Notifications", href: "/landlord/notifications", icon: Bell },
  ],
  STUDENT: [
    { label: "Dashboard", href: "/student/dashboard", icon: LayoutDashboard },
    { label: "Find accommodation", href: "/student/accommodation", icon: Search },
    { label: "Applications", href: "/student/applications", icon: ClipboardList },
    { label: "My agreement", href: "/student/agreement", icon: FileSignature },
    { label: "Payments", href: "/student/payments", icon: CreditCard },
    { label: "Maintenance", href: "/student/maintenance", icon: Wrench },
    { label: "Documents", href: "/student/documents", icon: FileText },
    { label: "Notifications", href: "/student/notifications", icon: Bell },
    { label: "Profile", href: "/student/profile", icon: UserRound },
  ],
  CLEANER: [
    { label: "My tasks", href: "/cleaner/tasks", icon: ListChecks },
    { label: "History", href: "/cleaner/history", icon: History },
    { label: "Notifications", href: "/cleaner/notifications", icon: Bell },
  ],
};

export const homeIcon = Home;
