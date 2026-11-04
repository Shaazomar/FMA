import { RoleName } from "@/generated/prisma/enums";
import { ForbiddenError } from "@/lib/errors";
import type { Permission } from "./matrix";

// The authenticated caller. Built only from the database, never from input.
export type Actor = {
  userId: string;
  email: string;
  name: string;
  role: RoleName;
  permissions: ReadonlySet<string>;
  studentId: string | null;
  landlordId: string | null;
};

export const ROLE_PRIORITY: RoleName[] = [RoleName.ADMIN, RoleName.STAFF, RoleName.LANDLORD, RoleName.CLEANER, RoleName.STUDENT];

export const ROLE_HOME: Record<RoleName, string> = {
  ADMIN: "/admin/dashboard",
  STAFF: "/staff/dashboard",
  LANDLORD: "/landlord/dashboard",
  STUDENT: "/student/dashboard",
  CLEANER: "/cleaner/tasks",
};

export const can = (actor: Actor, permission: Permission) => actor.permissions.has(permission);

export function assertCan(actor: Actor, permission: Permission) {
  if (!can(actor, permission)) throw new ForbiddenError();
}

export const isBackOffice = (actor: Actor) => actor.role === RoleName.ADMIN || actor.role === RoleName.STAFF;
