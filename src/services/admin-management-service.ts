import "server-only";

import { UserRole } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { isTrackSuperAdmin } from "@/services/track-service";

export class AdminManagementError extends Error {
  constructor(public readonly code: "FORBIDDEN" | "NOT_FOUND" | "CONFLICT", message: string) {
    super(message);
  }
}

const accountSelect = { id: true, email: true, name: true, role: true, emailVerified: true } as const;

export async function getAdminManagementData(actorId: string, email: string) {
  if (!(await isTrackSuperAdmin(actorId))) return null;
  const actor = await prisma.betterAuthUser.findUnique({ where: { id: actorId }, select: { email: true, emailVerified: true } });
  if (!actor?.emailVerified) return null;
  const [admins, target] = await Promise.all([
    prisma.betterAuthUser.findMany({ where: { role: UserRole.ADMIN }, select: accountSelect, orderBy: { email: "asc" } }),
    email ? prisma.betterAuthUser.findUnique({ where: { email }, select: accountSelect }) : Promise.resolve(null),
  ]);
  const protect = (account: (typeof admins)[number]) => ({
    ...account,
    protected: account.id === actorId || account.email.toLowerCase() === actor.email.toLowerCase(),
  });
  return { admins: admins.map(protect), target: target ? protect(target) : null };
}

export async function changeAdminRole(actorId: string, targetId: string, email: string, expectedRole: UserRole, nextRole: UserRole) {
  if (!Object.values(UserRole).includes(expectedRole) || !Object.values(UserRole).includes(nextRole) || expectedRole === nextRole) {
    throw new AdminManagementError("FORBIDDEN", "Invalid role change.");
  }
  if (actorId === targetId) throw new AdminManagementError("FORBIDDEN", "The owner account cannot be changed here.");

  await prisma.$transaction(async (tx) => {
    if (!(await isTrackSuperAdmin(actorId, tx))) {
      throw new AdminManagementError("FORBIDDEN", "Only the verified owner can manage admins.");
    }
    const actor = await tx.betterAuthUser.findUnique({ where: { id: actorId }, select: { email: true, emailVerified: true } });
    if (!actor?.emailVerified) throw new AdminManagementError("FORBIDDEN", "Only the verified owner can manage admins.");
    const target = await tx.betterAuthUser.findUnique({ where: { id: targetId }, select: accountSelect });
    if (!target) throw new AdminManagementError("NOT_FOUND", "Account not found.");
    if (target.email.toLowerCase() === actor.email.toLowerCase()) {
      throw new AdminManagementError("FORBIDDEN", "The owner account cannot be changed here.");
    }
    if (target.email !== email || target.role !== expectedRole) {
      throw new AdminManagementError("CONFLICT", "Account changed. Reload and confirm again.");
    }
    if (nextRole === UserRole.ADMIN && !target.emailVerified) {
      throw new AdminManagementError("FORBIDDEN", "The account must verify its email before becoming an admin.");
    }
    const result = await tx.betterAuthUser.updateMany({
      where: { id: targetId, email, role: expectedRole, ...(nextRole === UserRole.ADMIN ? { emailVerified: true } : {}) },
      data: { role: nextRole },
    });
    if (result.count !== 1) throw new AdminManagementError("CONFLICT", "Account changed. Reload and confirm again.");
  });
}
