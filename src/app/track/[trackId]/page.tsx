import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { AppShell } from "@/components/shared/app-shell";
import { AnnotationViewer } from "@/app/track/_components/annotation-viewer";
import { PracticeResumeTracker } from "@/components/shared/practice-resume-tracker";
import { auth } from "@/lib/auth";
import { getMediaLinkConfiguration } from "@/services/media-link-service";
import { SetListService } from "@/services/setlist-service";
import { getChartReviewFeedback, TrackService, type AnnotationTrack } from "@/services/track-service";
import type { AnnotationViewerData } from "@/types/track";

export const metadata: Metadata = {
  title: "Chord Chart/Tab | ChordPH",
  description: "View a personal chord chart or tab.",
};

export default async function TrackPage({
  params,
}: {
  params: Promise<{ trackId: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });

  const { trackId } = await params;
  const viewerId = session?.user?.id ?? null;
  const [track, quickAddSetLists, canDeleteChordChart, canReviewCharts] = await Promise.all([
    TrackService.getViewableAnnotationTrack(trackId, viewerId),
    viewerId
      ? SetListService.listSetListsForQuickAdd(viewerId, trackId)
      : Promise.resolve([]),
    viewerId ? TrackService.isTrackSuperAdmin(viewerId) : Promise.resolve(false),
    viewerId ? TrackService.isChartReviewer(viewerId) : Promise.resolve(false),
  ]);

  if (!track) {
    notFound();
  }

  const isOwner = viewerId === track.ownerId;

  return (
    <AppShell>
      <PracticeResumeTracker
        item={{
          href: `/track/${track.id}#song-chart`,
          id: track.id,
          key: track.key,
          subtitle: track.artistName,
          tempo: track.tempo,
          title: track.title,
          type: "track",
        }}
      />
      <AnnotationViewer
        canDeleteChordChart={canDeleteChordChart}
        canEditSubmittedChart={canReviewCharts && track.visibilityStatus === "PUBLIC" && track.publicityStatus === "APPROVED"}
        mediaLinkConfiguration={getMediaLinkConfiguration()}
        autoScroll
        quickAddSetLists={quickAddSetLists}
        track={toViewerData(track, {
          isOwner,
          isAuthenticated: Boolean(viewerId),
        })}
      />
    </AppShell>
  );
}

function toViewerData(
  track: AnnotationTrack,
  viewer: { isOwner: boolean; isAuthenticated: boolean },
): AnnotationViewerData {
  const feedback = viewer.isOwner ? getChartReviewFeedback(track.metadata) : null;
  return {
    id: track.id,
    title: track.title,
    artistName: track.artistName,
    key: track.key,
    tuning: track.tuning,
    capo: track.capo,
    tempo: track.tempo,
    timeSignature: track.timeSignature ?? "",
    tags: track.tags,
    lyricsAndChords: track.annotation?.lyricsAndChords ?? "",
    notes: viewer.isOwner ? (track.annotation?.notes ?? "") : "",
    ...(feedback ? { reviewFeedback: { decision: feedback.decision, note: feedback.note } } : {}),
    youtubeLink: track.youtubeLink,
    spotifyLink: track.spotifyLink,
    audio: track.musicFile
      ? {
          playbackUrl: `/music/files/${encodeURIComponent(track.musicFile.id)}/play`,
          originalFileName: track.musicFile.originalFileName,
        }
      : null,
    updatedAt: track.updatedAt.toISOString(),
    isOwner: viewer.isOwner,
    isAuthenticated: viewer.isAuthenticated,
    isPublic: track.visibilityStatus === "PUBLIC" && track.publicityStatus === "APPROVED",
    publicityStatus: track.publicityStatus,
  };
}
