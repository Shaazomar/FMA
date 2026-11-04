import type { PrismaClient } from "../src/generated/prisma/client";
import { RoleName } from "../src/generated/prisma/enums";
import { PERMISSIONS, ROLE_PERMISSIONS } from "../src/lib/permissions/matrix";

// Adds missing roles, permissions and default grants. It never removes a grant,
// so changes an admin made in Settings survive a redeploy.
export async function seedPermissions(client: PrismaClient) {
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await client.permission.upsert({ where: { key }, create: { key, description }, update: { description } });
  }
  for (const name of Object.values(RoleName)) {
    const existed = await client.role.findUnique({ where: { name } });
    const role = await client.role.upsert({ where: { name }, create: { name }, update: {} });
    if (existed && name !== RoleName.ADMIN) continue;
    for (const key of ROLE_PERMISSIONS[name]) {
      const permission = await client.permission.findUniqueOrThrow({ where: { key } });
      await client.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
        create: { roleId: role.id, permissionId: permission.id },
        update: {},
      });
    }
  }
}
