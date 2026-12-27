import "server-only";

import { GroupMembershipStatus, GroupRole, UserRole, type Prisma } from "@/generated/prisma/client";
import { GroupPermission, hasGroupPermission } from "@/lib/groups/permissions";
import prisma from "@/lib/prisma";

function authorizedRequester(userId: string): Prisma.GroupMembershipWhereInput {
  return {
    userId, status: GroupMembershipStatus.ACCEPTED,
    OR: [
      { role: { in: Object.values(GroupRole).filter(role => hasGroupPermission(role, GroupPermission.MANAGE_CONTENT)) } },
      { user: { role: UserRole.ADMIN } },
    ],
  };
}

export async function canRevealBandMemberEmail(userId: string, groupId: string): Promise<boolean> {
  return Boolean(await prisma.groupMembership.findFirst({
    where: { groupId, ...authorizedRequester(userId) }, select: { userId: true },
  }));
}

export async function revealBandMemberEmail(userId: string, groupId: string, memberUserId: string): Promise<string | null> {
  const member = await prisma.groupMembership.findFirst({
    where: {
      groupId, userId: memberUserId, status: GroupMembershipStatus.ACCEPTED,
      group: { memberships: { some: authorizedRequester(userId) } },
    },
    select: { user: { select: { email: true } } },
  });
  return member?.user.email ?? null;
}
