import { SongNavigationControl } from "@/components/shared/song-navigation";
import { ScrollExit } from "@/app/setlists/_components/scroll-exit";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { AnnotationViewer } from "@/app/track/_components/annotation-viewer";
import { AppShell } from "@/components/shared/app-shell";
import { auth } from "@/lib/auth";
import {
  parseSetListTrackArrangement,
  parseSetListTrackTranspose,
} from "@/lib/setlists/setlist-track-settings";
import { SetListService } from "@/services/setlist-service";
import { getMediaLinkConfiguration } from "@/services/media-link-service";
import type { AnnotationViewerData } from "@/types/track";

export const metadata: Metadata = {
  title: "Setlist Arrangement | ChordPH",
  description: "View a customized track arrangement within a setlist.",
};

export default async function SetListTrackArrangementPage({
  params,
}: {
  params: Promise<{ setListId: string; setListTrackId: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user?.id) {
    redirect("/login");
  }

  const { setListId, setListTrackId } = await params;
  const item = await SetListService.getSetListTrackArrangement(
    session.user.id,
    setListId,
    setListTrackId,
  );

  if (!item || !item.track.annotation) {
    notFound();
  }

  const playlist = await SetListService.getSetListForOwner(session.user.id, setListId);
  const currentIndex = playlist?.tracks.findIndex((track) => track.id === setListTrackId) ?? -1;
  const previousTrack = currentIndex > 0 ? playlist?.tracks[currentIndex - 1] : undefined;
  const nextTrack = currentIndex >= 0 ? playlist?.tracks[currentIndex + 1] : undefined;
  const arrangement = parseSetListTrackArrangement(item.settings);
  const transposeSemitones = parseSetListTrackTranspose(item.settings);
  const baseKey = arrangement?.key ?? item.track.key;
  const lyricsAndChords =
    arrangement?.lyricsAndChords ?? item.track.annotation.lyricsAndChords;
  const isRootOwner = item.track.ownerId === session.user.id;
  const track: AnnotationViewerData = {
    id: item.track.id,
    title: item.track.title,
    artistName: item.track.artistName,
    key: baseKey,
    tuning: arrangement?.tuning ?? item.track.tuning,
    capo: arrangement?.capo ?? item.track.capo,
    tempo: arrangement?.tempo ?? item.track.tempo,
    timeSignature: arrangement?.timeSignature ?? item.track.timeSignature ?? "",
    tags: item.track.tags,
    lyricsAndChords,
    notes:
      arrangement?.notes ?? (isRootOwner ? item.track.annotation.notes : ""),
    youtubeLink: item.track.youtubeLink,
    spotifyLink: item.track.spotifyLink,
    audio: item.track.musicFile
      ? {
          playbackUrl: `/music/files/${encodeURIComponent(item.track.musicFile.id)}/play`,
          originalFileName: item.track.musicFile.originalFileName,
        }
      : null,
    updatedAt: item.track.updatedAt.toISOString(),
    isOwner: isRootOwner,
    isAuthenticated: true,
    isPublic: item.track.visibilityStatus === "PUBLIC" && item.track.publicityStatus === "APPROVED",
    publicityStatus: item.track.publicityStatus,
  };
  const quickAddSetLists = await SetListService.listSetListsForQuickAdd(
    session.user.id,
    item.track.id,
    item.settings,
  );

  return (
    <AppShell>
      <AnnotationViewer
        songNavigation={{ previous: <SongNavigationControl direction="previous" song={previousTrack ? { href: `/setlists/${setListId}/tracks/${previousTrack.id}`, title: previousTrack.track.title } : undefined} />, next: <SongNavigationControl direction="next" song={nextTrack ? { href: `/setlists/${setListId}/tracks/${nextTrack.id}`, title: nextTrack.track.title } : undefined} /> }}
        mediaLinkConfiguration={getMediaLinkConfiguration()}
        quickAddSetLists={quickAddSetLists}
        setListContext={{
          canArrangeSections: item.setList.ownerId === session.user.id,
          isSetListCopy: item.track.visibilityStatus === "SETLIST_ONLY",
          canResetToOriginal: Boolean(item.track.originalTrack && (
            item.track.originalTrack.ownerId === session.user.id ||
            (item.track.originalTrack.visibilityStatus === "PUBLIC" && item.track.originalTrack.publicityStatus === "APPROVED")
          )),
          arrangementLabel: arrangement?.label || null,
          setListId: item.setList.id,
          setListTitle: item.setList.title,
          setListTrackId: item.id,
          transposeSemitones,
        }}
        track={track}
      />
      <ScrollExit href={`/setlists/${setListId}`} />
    </AppShell>
  );
}
