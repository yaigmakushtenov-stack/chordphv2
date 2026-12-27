"use server";

import "server-only";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { actionFailure, actionSuccess, type ActionResult } from "@/lib/actions";
import { AdminManagementError, changeAdminRole } from "@/services/admin-management-service";

export async function setAdminRole(input: { targetId: string; email: string; expectedRole: "USER" | "ADMIN"; nextRole: "USER" | "ADMIN" }): Promise<ActionResult<null>> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return actionFailure("UNAUTHENTICATED", "Sign in to manage admins.");
  if (!input || typeof input.targetId !== "string" || !input.targetId.trim() || input.targetId.length > 255 ||
    typeof input.email !== "string" || !input.email.trim() || input.email.length > 255 ||
    !["USER", "ADMIN"].includes(input.expectedRole) || !["USER", "ADMIN"].includes(input.nextRole) || input.expectedRole === input.nextRole) {
    return actionFailure("VALIDATION_ERROR", "Invalid account change.");
  }
  try {
    await changeAdminRole(session.user.id, input.targetId, input.email, input.expectedRole, input.nextRole);
    revalidatePath("/admin/manage-admins");
    revalidatePath("/admin/chart-approvals");
    revalidatePath("/");
    return actionSuccess(null);
  } catch (error) {
    if (error instanceof AdminManagementError) return actionFailure(error.code, error.message);
    throw error;
  }
}
