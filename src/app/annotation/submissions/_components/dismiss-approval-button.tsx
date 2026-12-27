"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import * as TrackActions from "@/actions/track-actions";
import { showToast } from "@/components/shared/toast";

export function DismissApprovalButton({ trackId, noticeId, title }: { trackId: string; noticeId: string; title: string }) {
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
      router.refresh();
    });
  }

  return (
    <button type="button" onClick={dismiss} disabled={isPending} aria-label={`Dismiss approval notice for ${title}`} title="Dismiss notice" aria-busy={isPending}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-[#dedede] text-[#444] hover:bg-[#f5f5f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] disabled:opacity-55 dark:border-[#38383c] dark:text-[#e4e4e7] dark:hover:bg-[#27272a]">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-5"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  );
}


export function DismissAllApprovalMenu() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setIsOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") { setIsOpen(false); trigger.current?.focus(); }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  function dismissAll() {
    setIsOpen(false);
    trigger.current?.focus();
    startTransition(async () => {
      const result = await TrackActions.dismissAllChartApprovalNotices();
      if (!result.ok) {
        showToast({ title: "Could not dismiss notices", description: result.error.message, tone: "error" });
      } else {
        showToast({ title: result.data.skipped ? "Approval notices updated" : "Approval notices dismissed", description: result.data.skipped ? "Some notices changed and remain available. Your charts are unchanged." : "Your charts are still in your library.", tone: "success" });
      }
      router.refresh();
    });
  }

  return (
    <div ref={root} className="relative shrink-0">
      <button ref={trigger} type="button" aria-label="Approval notice actions" title="Approval notice actions" aria-expanded={isOpen} aria-busy={isPending} disabled={isPending} onClick={() => setIsOpen((open) => !open)} className="inline-flex size-11 items-center justify-center rounded-full border border-[#dedede] text-[#444] hover:bg-[#f5f5f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] disabled:opacity-55 dark:border-[#38383c] dark:text-[#e4e4e7] dark:hover:bg-[#27272a]">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="size-5"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>
      </button>
      {isOpen ? (
        <div className="absolute right-0 top-full z-20 mt-1 w-max rounded-xl border border-[#dedede] bg-white p-1 shadow-lg dark:border-[#38383c] dark:bg-[#202023]">
          <button type="button" onClick={dismissAll} className="block min-h-11 w-full rounded-lg px-4 py-2 text-left text-[13px] font-bold text-[#444] hover:bg-[#f5f5f5] focus-visible:outline-2 focus-visible:outline-[#ed1746] dark:text-[#e4e4e7] dark:hover:bg-[#27272a]">Dismiss all notices</button>
        </div>
      ) : null}
    </div>
  );
}
