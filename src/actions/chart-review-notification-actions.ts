"use server";

import "server-only";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { listChartReviewBellItems } from "@/services/chart-review-notification-service";
import type { NotificationItemData } from "@/components/shared/notifications/notification-item";

export async function listMyChartReviewNotifications(): Promise<NotificationItemData[]> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return [];
  return listChartReviewBellItems(session.user.id);
}
