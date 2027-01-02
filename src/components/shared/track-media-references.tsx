"use client";

import Link from "next/link";
import { YouTubePinContext } from "@/components/shared/chart-playback-toolbar";
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import * as TrackActions from "@/actions/track-actions";
import { TrackAudioAttachment } from "@/app/track/_components/audio/track-audio-attachment";
import { PracticeAudioPlayer } from "@/components/shared/practice-audio-player";
import type { MediaLinkConfiguration, TrackMediaData } from "@/types/media-link";
import styles from "./track-media-references.module.css";

type MediaTrack = TrackMediaData & { title: string } & (
  | { id: string; isOwner: boolean }
  | { isOwner: false }
);

export function TrackMediaReferences({ track, configuration }: {
  track: MediaTrack;
  configuration?: MediaLinkConfiguration;
}) {
  const [isYouTubePlayerOpen, setIsYouTubePlayerOpen] = useState(false);
  const [isAudioPlayerOpen, setIsAudioPlayerOpen] = useState(false);
  const [hasOpenedAudioPlayer, setHasOpenedAudioPlayer] = useState(false);
  const audioPlayerId = useId();
  const youtubeVideoId = track.youtubeLink
    ? getYouTubeVideoId(track.youtubeLink)
    : null;
  return (
    <div className="mt-4 w-full min-w-0 max-w-[560px]">
      <div className="@container/media">
        <div className="grid grid-cols-3 items-start gap-1 @[360px]/media:gap-2">
          {track.youtubeLink ? (
            youtubeVideoId ? (
              <button
                type="button"
                aria-expanded={isYouTubePlayerOpen}
                aria-label={isYouTubePlayerOpen ? "Hide YouTube player" : "Play YouTube"}
                title={isYouTubePlayerOpen ? "Hide YouTube player" : "Play YouTube"}
                onClick={() => setIsYouTubePlayerOpen((open) => !open)}
                className={`inline-flex h-9 min-w-0 items-center justify-center gap-1 font-sans @[360px]/media:gap-2 rounded-full border px-1 @[360px]/media:px-2 text-[11px] font-black transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] ${
                  isYouTubePlayerOpen
                    ? "border-[#ff0000] bg-[#ff0000] text-white"
                    : "border-red-200 bg-red-50 text-red-700 hover:border-[#ff0000] dark:border-red-950 dark:bg-red-950/30 dark:text-red-300"
                }`}
              >
                <span className="flex size-5 items-center justify-center rounded-full bg-[#ff0000] text-white">
                  <YouTubeIcon />
                </span>
                <span><span className="hidden @[480px]/media:inline">{isYouTubePlayerOpen ? "Hide " : "Play "}</span>YouTube</span>
              </button>
            ) : (
              <MediaExternalLink
                href={track.youtubeLink}
                label="Open YouTube"
                provider="youtube"
                trackTitle={track.title}
              />
            )
          ) : (
            <MissingMediaLink track={track} provider="youtube" canAutoFind={configuration?.youtube === true} />
          )}
          {track.spotifyLink ? (
            <MediaExternalLink
              href={track.spotifyLink}
              label="Open Spotify"
              provider="spotify"
              trackTitle={track.title}
            />
          ) : (
            <MissingMediaLink track={track} provider="spotify" canAutoFind={configuration?.spotify === true} />
          )}
          {track.audio ? (
            <button
              type="button"
              aria-expanded={isAudioPlayerOpen}
              aria-controls={audioPlayerId}
              aria-label={isAudioPlayerOpen ? "Hide MP3 player" : "Show MP3 player"}
              title={isAudioPlayerOpen ? "Hide MP3 player" : "Show MP3 player"}
              onClick={() => {
                setHasOpenedAudioPlayer(true);
                setIsAudioPlayerOpen((open) => !open);
              }}
              className={`inline-flex h-9 min-w-0 items-center justify-center gap-1 font-sans @[360px]/media:gap-2 rounded-full border px-1 @[360px]/media:px-2 text-[11px] font-black transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] ${isAudioPlayerOpen
                ? "border-[#ed1746] bg-[#fff0f3] text-[#ed1746] hover:bg-[#ffe4ea] dark:border-[#ed1746] dark:bg-[#3a111d] dark:text-[#fb7185] dark:hover:bg-[#501426]"
                : "border-[#dedede] bg-white text-[#555] hover:border-[#ed1746] hover:text-[#ed1746] dark:border-[#3a3a3f] dark:bg-[#202023] dark:text-[#d4d4d8] dark:hover:border-[#fb7185] dark:hover:text-[#fb7185]"}`}
            >
              <AudioIcon />
              <span><span className="hidden @[480px]/media:inline">{isAudioPlayerOpen ? "Hide " : "Show "}</span>MP3</span>
            </button>
          ) : null}
          {track.isOwner && !track.audio ? (
            <TrackAudioAttachment
              icon={<AudioIcon muted />}
              onAttach={(musicFileId) =>
                TrackActions.attachAudio({ trackId: track.id, musicFileId })
              }
            />
          ) : null}
          {!track.isOwner && !track.audio ? (
            <span title="MP3 not added" aria-label="MP3 not added" className="inline-flex h-9 min-w-0 items-center justify-center gap-1 font-sans @[360px]/media:gap-2 rounded-full border border-dashed border-[#dedede] bg-white px-1 @[360px]/media:px-2 text-[11px] font-black text-[#777] dark:border-[#3a3a3f] dark:bg-[#202023] dark:text-[#a1a1aa]">
              <AudioIcon muted /> <span>MP3<span className="hidden @[480px]/media:inline"> not added</span></span>
            </span>
          ) : null}
        </div>
      </div>
      {isYouTubePlayerOpen && youtubeVideoId ? (
        <YouTubePlayer key={youtubeVideoId} videoId={youtubeVideoId} title={track.title} />
      ) : null}

      {track.audio ? (
        <div id={audioPlayerId} hidden={!isAudioPlayerOpen} className="mt-3 w-full">
          {hasOpenedAudioPlayer ? (
            <PracticeAudioPlayer
              src={track.audio.playbackUrl}
              title={track.title}
              hidden={!isAudioPlayerOpen}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function MissingMediaLink({ track, provider, canAutoFind }: {
  track: MediaTrack;
  provider: "youtube" | "spotify";
  canAutoFind: boolean;
}) {
  const label = provider === "youtube" ? "YouTube" : "Spotify";
  const className = "inline-flex h-9 min-w-0 items-center justify-center gap-1 font-sans @[360px]/media:gap-2 rounded-full border border-dashed border-[#c9c9c9] bg-white px-1 @[360px]/media:px-2 text-[11px] font-bold text-[#555] dark:border-[#48484e] dark:bg-[#202023] dark:text-[#d4d4d8]";
  const content = (
    <>
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#71717a] text-white dark:bg-[#71717a] dark:text-white">
        {provider === "youtube" ? <YouTubeIcon muted /> : <SpotifyIcon />}
      </span>
      <span className="@[480px]/media:hidden">{label}</span>
      <span className="hidden truncate @[480px]/media:inline">{track.isOwner ? (canAutoFind ? "Add link or Auto Find" : "Add link") : `${label} not added`}</span>
    </>
  );
  return track.isOwner ? (
    <Link
      href={`/track/${track.id}/annotate#track-references`}
      aria-label={`Add ${label} link${canAutoFind ? " or find a match automatically" : ""}`}
      title={`Open track references to add a ${label} link${canAutoFind ? " or use Auto Find" : ""}`}
      className={`${className} transition hover:border-[#999] hover:bg-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] dark:hover:border-[#71717a] dark:hover:bg-[#29292d]`}
    >{content}</Link>
  ) : <span title={`${label} not added`} aria-label={`${label} not added`} className={className}>{content}</span>;
}

function MediaExternalLink({
  href,
  label,
  provider,
  trackTitle,
}: {
  href: string;
  label: string;
  provider: "spotify" | "youtube";
  trackTitle: string;
}) {
  const isYouTube = provider === "youtube";

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={`${label} for ${trackTitle}`}
      title={`${label} for ${trackTitle}`}
      className={`inline-flex h-9 min-w-0 items-center justify-center gap-1 font-sans @[360px]/media:gap-2 rounded-full border px-1 @[360px]/media:px-2 text-[11px] font-black transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] ${
        isYouTube
          ? "border-red-200 bg-red-50 text-red-700 hover:border-[#ff0000] dark:border-red-950 dark:bg-red-950/30 dark:text-red-300"
          : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-[#1db954] dark:border-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-300"
      }`}
    >
      <span
        className={`flex size-5 items-center justify-center rounded-full text-white ${
          isYouTube ? "bg-[#ff0000]" : "bg-[#1db954]"
        }`}
      >
        {isYouTube ? <YouTubeIcon /> : <SpotifyIcon />}
      </span>
      <span className="@[480px]/media:hidden">{isYouTube ? "YouTube" : "Spotify"}</span>
      <span className="hidden @[480px]/media:inline">{label}</span>
    </a>
  );
}

const phoneQuery = "not all and (min-width: 720px) and (min-height: 500px)";

function YouTubePlayer({ videoId, title }: { videoId: string; title: string }) {
  const [minimized, setMinimized] = useState(false);
  const playerId = useId();
  const pin = useContext(YouTubePinContext);
  const [mobile, setMobile] = useState(() => window.matchMedia(phoneQuery).matches);
  const pinned = mobile && pin?.pinned;
  const player = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!pinned || !player.current) return;
    const slot = player.current.parentElement;
    if (!slot) return;
    const space = player.current.getBoundingClientRect().bottom + 8;
    const overlap = space - slot.getBoundingClientRect().bottom;
    if (overlap <= 0) return;
    slot.style.paddingBottom = `${Math.min(space, overlap)}px`;
    return () => { slot.style.removeProperty("padding-bottom"); };
  }, [pinned]);

  useEffect(() => {
    const media = window.matchMedia(phoneQuery);
    function resize() {
      setMobile(media.matches);
      setMinimized(false);
    }
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);

  return (
    <div
      ref={mobile ? pin?.register : undefined}
      data-youtube-slot
      data-mobile={mobile || undefined}
      data-pinned={pinned || undefined}
      className={styles.slot}
    >
      <div className={styles.placeholder}>{mobile ? "YouTube is pinned above" : "YouTube is in the lower right"}</div>
      <div ref={player} className={styles.player} data-minimized={!mobile && minimized}>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={mobile ? undefined : !minimized}
          aria-controls={playerId}
          aria-label={mobile ? "Return YouTube to links" : minimized ? "Restore YouTube player" : "Minimize YouTube player"}
          onClick={() => mobile ? pin?.setPinned(false) : setMinimized(value => !value)}
        >
          {mobile ? "Return YouTube to links" : "YouTube"}
          <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
            <path d={mobile ? "M4 7l6 6 6-6" : minimized ? "M4 10h12M10 4v12" : "M4 10h12"} />
          </svg>
        </button>
        <iframe
          id={playerId}
          src={`https://www.youtube.com/embed/${videoId}?playsinline=1`}
          title={`${title} on YouTube`}
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="block aspect-video min-h-[200px] w-full"
        />
      </div>
    </div>
  );
}

function getYouTubeVideoId(value: string): string | null {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    let videoId: string | null = null;

    if (hostname === "youtu.be") {
      videoId = url.pathname.split("/").filter(Boolean)[0] ?? null;
    } else if (
      hostname === "youtube.com" ||
      hostname === "m.youtube.com" ||
      hostname === "music.youtube.com"
    ) {
      const [route, routeId] = url.pathname.split("/").filter(Boolean);
      videoId =
        url.searchParams.get("v") ??
        (["embed", "shorts", "live"].includes(route) ? routeId : null) ??
        null;
    }

    return videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : null;
  } catch {
    return null;
  }
}

function YouTubeIcon({ muted = false }: { muted?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className="size-3.5"
    >
      <rect x="2.5" y="6" width="19" height="12" rx="4" fill="currentColor" />
      <path d="m10 9 5 3-5 3V9Z" fill={muted ? "#71717a" : "#ff0000"} />
    </svg>
  );
}

function SpotifyIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className="size-3.5"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <path d="M5.5 9.5c4.4-1.3 9.2-.9 13 1" />
      <path d="M6.3 13c3.7-.9 7.8-.6 11 1" />
      <path d="M7.2 16.4c3-.6 6.3-.3 8.9.8" />
    </svg>
  );
}

function AudioIcon({ muted = false }: { muted?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className={`size-4 ${muted ? "text-[#777] dark:text-[#a1a1aa]" : "text-[#ed1746] dark:text-[#fb7185]"}`}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 18V5l10-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="16" cy="16" r="3" />
    </svg>
  );
}
