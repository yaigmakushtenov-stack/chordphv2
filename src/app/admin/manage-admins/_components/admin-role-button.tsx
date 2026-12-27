"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import * as AdminManagementActions from "@/actions/admin-management-actions";
import { showToast } from "@/components/shared/toast";

export function AdminRoleButton({ account }: { account: { id: string; name: string; email: string; role: "USER" | "ADMIN"; protected: boolean } }) {
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const router = useRouter();
  const nextRole = account.role === "ADMIN" ? "USER" : "ADMIN";
  const label = nextRole === "ADMIN" ? "Grant admin" : "Remove admin";
  if (account.protected) return <span className="text-xs font-bold">Owner · protected</span>;
  const buttonClass = `rounded-full px-4 py-2 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] disabled:opacity-50 ${nextRole === "ADMIN" ? "bg-[#ed1746] text-white" : "border border-red-300 text-red-700 dark:border-red-900 dark:text-red-400"}`;

  if (!confirming) return <button type="button" disabled={pending} className={buttonClass} onClick={() => setConfirming(true)}>{label}</button>;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="max-w-full text-xs">Confirm {nextRole === "ADMIN" ? "grant" : "removal"} for {account.name}?</span>
      <button type="button" disabled={pending} className="rounded-full border border-[#dedede] px-4 py-2 text-xs font-bold dark:border-[#38383c]" onClick={() => setConfirming(false)}>Cancel</button>
      <button type="button" disabled={pending} className={buttonClass} onClick={() => startTransition(async () => {
        try {
          const result = await AdminManagementActions.setAdminRole({ targetId: account.id, email: account.email, expectedRole: account.role, nextRole });
          if (!result.ok) {
            showToast({ title: "Role not changed", description: result.error.message, tone: "error" });
            setConfirming(false);
            return;
          }
          showToast({ title: "Admin permissions updated", tone: "success" });
          setConfirming(false);
          router.refresh();
        } catch {
          showToast({ title: "Could not confirm the role change", description: "Reload the admin list before trying again.", tone: "error" });
        }
      })}>{pending ? "Saving…" : label}</button>
    </div>
  );
}
