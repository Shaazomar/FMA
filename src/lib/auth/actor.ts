import "server-only";
import { db } from "@/lib/database/client";
import { ROLE_PRIORITY, type Actor } from "@/lib/permissions/actor";

export async function loadActor(userId: string): Promise<Actor | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    include: {
      student: { select: { id: true } },
      landlord: { select: { id: true } },
      roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
    },
  });
  if (!user || !user.isActive || user.roles.length === 0) return null;
  const role = ROLE_PRIORITY.find((r) => user.roles.some((ur) => ur.role.name === r))!;
  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role,
    permissions: new Set(user.roles.flatMap((ur) => ur.role.permissions.map((rp) => rp.permission.key))),
    studentId: user.student?.id ?? null,
    landlordId: user.landlord?.id ?? null,
  };
}
