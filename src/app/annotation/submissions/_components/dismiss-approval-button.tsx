"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

import * as TrackActions from "@/actions/track-actions";
import { showToast } from "@/components/shared/toast";

export function DismissApprovalButton({ trackId, noticeId }: { trackId: string; noticeId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function dismiss() {
    startTransition(async () => {
      const result = await TrackActions.dismissChartApprovalNotice(trackId, noticeId);
      if (!result.ok) {
        showToast({ title: "Could not dismiss notice", description: result.error.message, tone: "error" });
        if (result.error.code === "CONFLICT") router.refresh();
        return;
      }
      showToast({ title: "Approval notice dismissed", description: "The chart is still in your library.", tone: "success" });
    });
  }

  return (
    <button type="button" onClick={dismiss} disabled={isPending}
      className="rounded-full border border-[#dedede] px-4 py-2 text-[12px] font-bold text-[#444] hover:bg-[#f5f5f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] disabled:opacity-55 dark:border-[#38383c] dark:text-[#e4e4e7] dark:hover:bg-[#27272a]">
      {isPending ? "Dismissing…" : "Dismiss notice"}
    </button>
  );
}
