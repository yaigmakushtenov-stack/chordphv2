"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import * as TrackActions from "@/actions/track-actions";
import { parseSongChartSource, SongChart } from "@/components/shared/chords/song-chart";
import { showToast } from "@/components/shared/toast";
import { transposeChordPro } from "@/lib/chords/chord-pro";

type PendingChartReviewProps = {
  trackId: string;
  trackRevision: string;
  annotationRevision: string;
  lyricsAndChords: string;
  queueHref: string;
  preferFlats: boolean;
};

export function PendingChartReview({ trackId, trackRevision, annotationRevision, lyricsAndChords, queueHref, preferFlats }: PendingChartReviewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [mode, setMode] = useState<"save" | "correct" | "reject" | null>(null);
  const [note, setNote] = useState("");
  const [editedChart, setEditedChart] = useState(lyricsAndChords);
  const previewChart = (mode === "correct" || mode === "save") ? editedChart : lyricsAndChords;
  const source = transposeChordPro(previewChart, 0, preferFlats ? "flats" : "sharps");
  const sections = parseSongChartSource(source, previewChart);
  const disabled = isPending || needsRefresh || completed;

  function submit(kind: "approve" | "save" | "correct" | "reject") {
    startTransition(async () => {
      const result = await TrackActions.reviewSubmittedChart(trackId, trackRevision, annotationRevision, { kind, note, lyricsAndChords: editedChart });
      if (!result.ok) {
        if (result.error.code === "CONFLICT") setNeedsRefresh(true);
        showToast({ title: "Could not save review", description: result.error.message, tone: "error" });
        return;
      }
      setCompleted(true);
      if (kind === "save") {
        showToast({ title: "Chart edits saved", description: "It remains private and pending approval.", tone: "success" });
        router.refresh();
      } else if (kind === "reject") {
        const { email } = result.data;
        showToast({
          title: "Chart returned for changes",
          description: email === "sent"
            ? "The review email was sent."
            : email === "unconfigured"
              ? "Notes were saved. Configure review email and retry from the Rejected queue."
              : "Notes were saved. Email is pending in the Rejected queue.",
          tone: email === "sent" ? "success" : "error",
        });
        router.replace("/admin/chart-approvals?queue=rejected");
      } else {
        showToast({ title: kind === "correct" ? "Chart corrected and published" : "Chart approved", description: result.data.email === "sent" ? "The uploader was notified in-app and by email." : "The uploader has an in-app approval notice.", tone: "success" });
        router.replace(queueHref);
      }
    });
  }

  return (
    <>
      {sections.length ? (
        <SongChart sections={sections} renderChord={(value) => <strong className="text-[#c90f39] dark:text-[#fb7185]">{value}</strong>} />
      ) : <p className="text-[13px] text-[#666] dark:text-[#a1a1aa]">This submission has no chart text.</p>}
      {mode ? (
        <section className="grid gap-3 rounded-xl border border-[#e4e4e4] p-4 dark:border-[#303034]">
          {mode === "correct" || mode === "save" ? (
            <label className="grid gap-2 text-[13px] font-bold">
              Corrected chart
              <textarea value={editedChart} maxLength={100_000} wrap="off" rows={10} disabled={disabled}
                onChange={(event) => setEditedChart(event.target.value)}
                className="w-full min-w-0 rounded-lg border border-[#dedede] p-3 text-[16px] font-mono font-normal focus-visible:outline-2 focus-visible:outline-[#ed1746] dark:border-[#3a3a3f] dark:bg-[#202023]" />
            </label>
          ) : null}
          {mode !== "save" ? <label className="grid gap-2 text-[13px] font-bold">
            Note to the uploader
            <textarea value={note} maxLength={2000} rows={4} disabled={disabled} onChange={(event) => setNote(event.target.value)}
              className="w-full min-w-0 rounded-lg border border-[#dedede] p-3 text-[16px] font-normal focus-visible:outline-2 focus-visible:outline-[#ed1746] dark:border-[#3a3a3f] dark:bg-[#202023]" />
          </label> : null}
          <p className="text-[12px] text-[#666] dark:text-[#a1a1aa]">{mode === "save" ? "Save edits without publishing. The uploader and their authorized band can continue using the private chart." : mode === "correct"
            ? "The corrected chart will go public. The uploader can read this note on their chart."
            : "The chart will return to the uploader for edits. This note will appear on their chart and in the review email."}</p>
        </section>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#ececec] pt-4 dark:border-[#303034]">
        {needsRefresh ? (
          <button type="button" onClick={() => router.refresh()} className="rounded-full px-4 py-2 text-[13px] font-bold text-[#c90f39] hover:bg-[#fff0f3] focus-visible:outline-2 focus-visible:outline-[#ed1746] dark:text-[#fb7185] dark:hover:bg-[#3a111d]">
            Reload chart
          </button>
        ) : null}
        {mode ? (
          <button type="button" onClick={() => { setMode(null); setNote(""); setEditedChart(lyricsAndChords); }} disabled={isPending || completed}
            className="rounded-full px-4 py-2 text-[13px] font-bold hover:bg-[#f5f5f5] focus-visible:outline-2 focus-visible:outline-[#ed1746] disabled:opacity-55 dark:hover:bg-[#27272a]">Back</button>
        ) : (
          <>
            <button type="button" onClick={() => setMode("save")} disabled={disabled} className={reviewButtonClass}>Edit chart</button>
            <button type="button" onClick={() => setMode("correct")} disabled={disabled} className={reviewButtonClass}>Correct with notes</button>
            <button type="button" onClick={() => setMode("reject")} disabled={disabled} className={reviewButtonClass}>Reject with notes</button>
          </>
        )}
        <button
          type="button"
          onClick={() => submit(mode ?? "approve")}
          disabled={disabled || Boolean(mode && mode !== "save" && !note.trim()) || ((mode === "correct" || mode === "save") && (!editedChart.trim() || editedChart === lyricsAndChords))}
          className="rounded-full bg-[#ed1746] px-5 py-2.5 text-[13px] font-bold text-white hover:bg-[#cf123b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] disabled:opacity-55 dark:hover:bg-[#ff315d]"
        >
          {completed ? "Saved" : isPending ? "Saving…" : mode === "save" ? "Save private corrections" : mode === "correct" ? "Publish corrected chart" : mode === "reject" ? "Return for changes" : "Approve and publish"}
        </button>
      </div>
    </>
  );
}

const reviewButtonClass = "rounded-full border border-[#dedede] px-4 py-2 text-[13px] font-bold hover:bg-[#f5f5f5] focus-visible:outline-2 focus-visible:outline-[#ed1746] disabled:opacity-55 dark:border-[#38383c] dark:hover:bg-[#27272a]";
