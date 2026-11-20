import "server-only";
import { db } from "@/lib/database/client";
import { ROLE_PRIORITY, type Actor } from "@/lib/permissions/actor";
import { RoleName } from "@/generated/prisma/enums";

export async function loadActor(userId: string): Promise<Actor | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    include: {
      roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
      managerPermissions: { include: { permission: true } },
    },
  });
  if (!user || !user.isActive || user.roles.length === 0) return null;
  const role = ROLE_PRIORITY.find((r) => user.roles.some((ur) => ur.role.name === r));
  if (!role) return null;

  const permissions = new Set(user.roles.flatMap((ur) => ur.role.permissions.map((rp) => rp.permission.key)));
  if (role === RoleName.MANAGER) {
    for (const override of user.managerPermissions) {
      if (override.granted) permissions.add(override.permission.key);
      else permissions.delete(override.permission.key);
    }
  }

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role,
    permissions,
  };
}
