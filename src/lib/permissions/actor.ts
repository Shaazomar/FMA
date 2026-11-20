import { RoleName } from "@/generated/prisma/enums";
import { ForbiddenError } from "@/lib/errors";
import type { Permission } from "./matrix";

// The authenticated back-office caller. Built only from the database, never from input.
// Only ADMIN and MANAGER have authenticated accounts; students and landlords use unique links.
export type Actor = {
  userId: string;
  email: string;
  name: string;
  role: RoleName;
  permissions: ReadonlySet<string>;
};

export const ROLE_PRIORITY: RoleName[] = [RoleName.ADMIN, RoleName.MANAGER];

export const ROLE_HOME: Record<RoleName, string> = {
  ADMIN: "/admin/dashboard",
  MANAGER: "/manager/dashboard",
};

export const can = (actor: Actor, permission: Permission) => actor.permissions.has(permission);

export function assertCan(actor: Actor, permission: Permission) {
  if (!can(actor, permission)) throw new ForbiddenError();
}

export const isBackOffice = (actor: Actor) => actor.role === RoleName.ADMIN || actor.role === RoleName.MANAGER;
