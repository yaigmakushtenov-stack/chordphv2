"use client";

import { useState, useTransition } from "react";
import * as TrackActions from "@/actions/track-actions";
import { showToast } from "@/components/shared/toast";

export function RejectedChartReview({ trackId, reviewId, note, emailSent }: {
  trackId: string;
  reviewId: string;
  note: string;
  emailSent: boolean;
}) {
  const [sent, setSent] = useState(emailSent);
  const [isPending, startTransition] = useTransition();

  function retryEmail() {
    startTransition(async () => {
      const result = await TrackActions.retryChartRejectionEmail(trackId, reviewId);
      if (!result.ok) {
        showToast({ title: "Could not send email", description: result.error.message, tone: "error" });
        return;
      }
      setSent(result.data.email === "sent");
      if (result.data.email === "sent") {
        showToast({ title: "Review email sent", tone: "success" });
      } else {
        showToast({ title: "Email is still pending", description: result.data.email === "unconfigured" ? "Review email is not configured." : "Check the sender configuration and the uploader’s email before retrying.", tone: "error" });
      }
    });
  }

  return (
    <section className="grid gap-3 rounded-xl border border-[#e4e4e4] p-4 dark:border-[#303034]">
      <h2 className="text-[14px] font-bold">Note sent back to the uploader</h2>
      <p className="whitespace-pre-wrap break-words text-[13px] text-[#444] dark:text-[#d4d4d8]">{note}</p>
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-[12px] text-[#666] dark:text-[#a1a1aa]" role="status">{sent ? "Review email sent" : "Review email pending"}</p>
        {!sent ? (
          <button type="button" onClick={retryEmail} disabled={isPending}
            className="rounded-full border border-[#dedede] px-4 py-2 text-[13px] font-bold hover:bg-[#f5f5f5] focus-visible:outline-2 focus-visible:outline-[#ed1746] disabled:opacity-55 dark:border-[#38383c] dark:hover:bg-[#27272a]">
            {isPending ? "Sending…" : "Retry email"}
          </button>
        ) : null}
      </div>
    </section>
  );
}
