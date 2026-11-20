"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export function QuickActions({ area, icon }: { area: string; icon: ReactNode }) {
  const items = [
    ["Register student", "students/new"],
    ["Allocate room", "allocations/new"],
    ["New cleaning task", "cleaning/new"],
    ["New maintenance request", "maintenance/new"],
    ["Check-in / Check-out", "check-in-out"],
    ["Add property", "properties/new"],
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="lg" className="hidden sm:inline-flex" />}>
        {icon}
        New
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {items.map(([label, path]) => (
          <DropdownMenuItem key={path} render={<Link href={`/${area}/${path}`} />}>{label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
