"use server";

import "server-only";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { actionFailure, actionSuccess, type ActionResult } from "@/lib/actions";
import { revealBandMemberEmail } from "@/services/band-member-email-service";

export async function revealMemberEmail(groupId: string, memberUserId: string): Promise<ActionResult<{ email: string }>> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return actionFailure("UNAUTHENTICATED", "Sign in to view member information.");
  if ([groupId, memberUserId].some(id => typeof id !== "string" || !id.trim() || id.length > 255)) {
    return actionFailure("VALIDATION_ERROR", "Invalid member.");
  }
  const email = await revealBandMemberEmail(session.user.id, groupId, memberUserId);
  return email ? actionSuccess({ email }) : actionFailure("FORBIDDEN", "Member information is unavailable.");
}
