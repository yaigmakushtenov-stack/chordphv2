import "server-only";

import { Prisma, PublicityStatus, UserRole, VisibilityStatus } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import type { NotificationItemData } from "@/components/shared/notifications/notification-item";

const limit = 15;
const pendingWhere = {
  visibilityStatus: VisibilityStatus.PRIVATE,
  publicityStatus: PublicityStatus.PENDING,
  annotation: { isNot: null },
} satisfies Prisma.TrackWhereInput;
const approvalWhere = {
  visibilityStatus: VisibilityStatus.PUBLIC,
  publicityStatus: PublicityStatus.APPROVED,
  annotation: { isNot: null },
  OR: [
    { metadata: { path: ["chartApproval", "dismissed"], equals: false } },
    { metadata: { path: ["chartApproval"], equals: Prisma.AnyNull }, OR: [
      { owner: { role: UserRole.USER } },
      { metadata: { path: ["chartReview", "decision"], equals: "corrected" } },
    ] },
  ],
} satisfies Prisma.TrackWhereInput;

export async function listChartReviewBellItems(userId: string): Promise<NotificationItemData[]> {
  const viewer = await prisma.betterAuthUser.findUnique({ where: { id: userId }, select: { role: true } });
  if (!viewer) return [];
  const trackOrder = [{ updatedAt: "desc" as const }, { id: "desc" as const }];
  const [pending, approved] = await Promise.all([
    viewer.role === UserRole.ADMIN ? prisma.track.findMany({
      where: pendingWhere, orderBy: trackOrder, take: limit,
      select: { id: true, title: true, updatedAt: true, owner: { select: { name: true } } },
    }) : Promise.resolve([]),
    prisma.track.findMany({
      where: { ownerId: userId, ...approvalWhere }, orderBy: trackOrder, take: limit,
      select: { id: true, title: true, updatedAt: true },
    }),
  ]);
  return [
    ...pending.map((row) => ({
      id: `chart-pending:${row.id}`, title: "Chart awaiting review",
      description: `${row.title} · Submitted by ${row.owner.name}`,
      href: `/admin/chart-approvals?track=${encodeURIComponent(row.id)}`,
      isRead: false, timeLabel: "Pending review", timestamp: row.updatedAt.getTime(),
    })),
    ...approved.map((row) => ({
      id: `chart-approved:${row.id}`, title: "Chart approved", description: row.title,
      href: "/annotation/submissions?queue=approved", isRead: false,
      timeLabel: "Approved", timestamp: row.updatedAt.getTime(),
    })),
  ].sort((a, b) => b.timestamp - a.timestamp).map((item) => ({
    id: item.id, title: item.title, description: item.description,
    href: item.href, isRead: item.isRead, timeLabel: item.timeLabel,
  }));
}
