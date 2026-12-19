import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { TrackMediaData } from "@/types/media-link";

export const trackMediaSelect = {
  youtubeLink: true,
  spotifyLink: true,
  musicFile: { select: { id: true, status: true } },
} satisfies Prisma.TrackSelect;

export function toTrackMedia(track: Prisma.TrackGetPayload<{ select: typeof trackMediaSelect }>): TrackMediaData {
  return {
    youtubeLink: track.youtubeLink,
    spotifyLink: track.spotifyLink,
    audio: track.musicFile?.status === "READY"
      ? { playbackUrl: `/music/files/${encodeURIComponent(track.musicFile.id)}/play` }
      : null,
  };
}
