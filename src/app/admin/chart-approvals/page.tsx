import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { PendingChartReview } from "@/app/admin/chart-approvals/_components/pending-chart-review";
import { RejectedChartReview } from "@/app/admin/chart-approvals/_components/rejected-chart-review";
import { AppShell } from "@/components/shared/app-shell";
import { Dashboard } from "@/components/shared/dashboard";
import { auth } from "@/lib/auth";
import { getChartReviewFeedback, TrackService } from "@/services/track-service";

const queuePath = "/admin/chart-approvals";
const linkClass = "inline-flex rounded-full border border-[#dedede] px-4 py-2 text-[13px] font-bold text-[#444] hover:bg-[#f5f5f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] dark:border-[#38383c] dark:text-[#e4e4e7] dark:hover:bg-[#27272a]";

export default async function ChartApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<{ offset?: string | string[]; track?: string | string[]; queue?: string | string[] }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user.id) redirect("/login");

  const params = await searchParams;
  const rejected = params.queue === "rejected";
  const rawOffset = typeof params.offset === "string" ? Number(params.offset) : 0;
  const offset = Number.isSafeInteger(rawOffset) && rawOffset >= 0 && rawOffset <= 2_147_483_617 ? rawOffset : 0;
  const trackId = typeof params.track === "string" && params.track.length <= 255 ? params.track : null;
  const queue = await TrackService.getAdminChartReviewQueue(session.user.id, offset, trackId, rejected);
  if (!queue) notFound();

  function queueUrl(pageOffset = 0, selectedId?: string) {
    const query = new URLSearchParams();
    if (rejected) query.set("queue", "rejected");
    if (pageOffset) query.set("offset", String(pageOffset));
    if (selectedId) query.set("track", selectedId);
    return query.size ? `${queuePath}?${query}` : queuePath;
  }
  const queueHref = queueUrl(offset);
  const selected = queue.selectedTrack;
  const feedback = selected && rejected ? getChartReviewFeedback(selected.metadata) : null;

  return (
    <AppShell mobileDocumentScroll={!trackId}>
      <Dashboard
        title={selected?.title ?? "Chart approvals"}
        description={selected ? `${selected.artistName} · Submitted by ${selected.owner.name}` : undefined}
        mobileDocumentScroll={!trackId}
        toolbar={trackId ? (
          <nav aria-label="Chart review navigation">
            <Link href={queueHref} className={linkClass}>{rejected ? "Back to rejected charts" : "Back to approvals"}</Link>
          </nav>
        ) : undefined}
      >
        {trackId ? (
          <div className="grid min-w-0 gap-4">
            {rejected ? (
              feedback?.decision === "rejected" && selected ? <RejectedChartReview key={feedback.id} trackId={selected.id} reviewId={feedback.id} note={feedback.note} emailSent={feedback.emailSent} />
                : <p className="text-[13px] text-[#666] dark:text-[#a1a1aa]">{selected ? "No review note is available for this rejection." : "This chart is no longer in the Rejected queue."}</p>
            ) : selected?.annotation ? (
              <PendingChartReview
                key={`${selected.id}-${selected.updatedAt.toISOString()}-${selected.annotation.updatedAt.toISOString()}`}
                trackId={selected.id}
                trackRevision={selected.updatedAt.toISOString()}
                annotationRevision={selected.annotation.updatedAt.toISOString()}
                lyricsAndChords={selected.annotation.lyricsAndChords}
                queueHref={queueHref}
                preferFlats={selected.key.includes("b")}
              />
            ) : <p className="text-[13px] text-[#666] dark:text-[#a1a1aa]">This submission is no longer pending.</p>}
          </div>
        ) : (
          <>
            <nav aria-label="Chart review queues" className="mb-4 flex flex-wrap gap-2">
              <Link href={queuePath} aria-current={rejected ? undefined : "page"} className={`${linkClass}${rejected ? "" : " ring-2 ring-[#ed1746]"}`}>Pending</Link>
              <Link href={`${queuePath}?queue=rejected`} aria-current={rejected ? "page" : undefined} className={`${linkClass}${rejected ? " ring-2 ring-[#ed1746]" : ""}`}>Rejected</Link>
            </nav>
            {queue.tracks.length ? (
              <ul className="divide-y divide-[#ececec] rounded-xl border border-[#e4e4e4] dark:divide-[#303034] dark:border-[#303034]">
                {queue.tracks.map((track) => (
                  <li key={track.id}>
                    <Link
                      href={queueUrl(offset, track.id)}
                      className="flex items-center justify-between gap-3 rounded-xl p-4 hover:bg-[#f5f5f5] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#ed1746] dark:hover:bg-[#202023]"
                    >
                      <span className="min-w-0">
                        <span className="block break-words text-[14px] font-bold">{track.title}</span>
                        <span className="mt-1 block break-words text-[12px] text-[#666] dark:text-[#a1a1aa]">{track.artistName} · Submitted by {track.owner.name}</span>
                      </span>
                      <span className="shrink-0 text-[12px] font-bold text-[#c90f39] dark:text-[#fb7185]">{rejected ? "View notes" : "Review"}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="text-[13px] text-[#666] dark:text-[#a1a1aa]">No {rejected ? "rejected" : "pending"} chord charts{offset ? " on this page" : ""}.</p>}
            {queue.previousOffset !== null || queue.nextOffset !== null ? (
              <nav aria-label="Approval pages" className="mt-4 flex flex-wrap gap-2">
                {queue.previousOffset !== null ? <Link href={queueUrl(queue.previousOffset)} className={linkClass}>Previous</Link> : null}
                {queue.nextOffset !== null ? <Link href={queueUrl(queue.nextOffset)} className={linkClass}>Next</Link> : null}
              </nav>
            ) : null}
          </>
        )}
      </Dashboard>
    </AppShell>
  );
}
