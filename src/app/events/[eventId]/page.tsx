import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { EventPlaylistEditor } from "@/app/events/_components/event-playlist-editor";
import { AppShell } from "@/components/shared/app-shell";
import { BackLink } from "@/components/shared/back-link";
import { Dashboard } from "@/components/shared/dashboard";
import { EntityEditForm } from "@/components/shared/entity-edit-form";
import { ShareLinkButton } from "@/components/shared/share-link-button";
import { auth } from "@/lib/auth";
import {
  getTransposedSetListKey,
  parseSetListTrackArrangement,
  parseSetListTrackTranspose,
} from "@/lib/setlists/setlist-track-settings";
import {
  canViewStageTrack,
  EventService,
  type EventDetailRecord,
} from "@/services/event-service";
import { GroupService } from "@/services/group-service";
import {
  SetListService,
  type SetListSummaryRecord,
} from "@/services/setlist-service";
import type {
  EventBandOptionData,
  EventDetailData,
  EventPlaylistOptionData,
} from "@/types/event";

export const metadata: Metadata = {
  title: "Event | ChordPH",
  description: "Manage event setlists and bands.",
};

export default async function EventDetailPage({
  params,
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
  params: Promise<{ eventId: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user?.id) {
    redirect("/login");
  }

  const { eventId } = await params;
  const [event, setLists, groupMemberships] = await Promise.all([
    EventService.getEventDetailForUser(session.user.id, eventId),
    SetListService.listSetListsForUser(session.user.id),
    GroupService.listGroupsForUser(session.user.id),
  ]);

  if (!event) {
    notFound();
  }

  const eventData = toEventDetailData(event);
  const canManageEvent = event.ownerId === session.user.id;
  const editing = (await searchParams).edit === "1";
  if (editing && !canManageEvent) notFound();
  const playlistOptions = toPlaylistOptions(setLists);
  const bandOptions = groupMemberships.map<EventBandOptionData>(
    (membership) => ({
      id: membership.group.id,
      name: membership.group.name,
    }),
  );

  return (
    <AppShell mobileDocumentScroll>
      <Dashboard
        mobileDocumentScroll
        headerNavigation={
          <div className="flex items-center justify-between gap-3">
            <BackLink href="/events">Events</BackLink>
            <div className="flex items-center gap-2">
              <ShareLinkButton
                path={`/events/${event.id}`}
                title={`${event.title} · ChordPH`}
              />
              {canManageEvent && !editing ? <Link href={`/events/${event.id}?edit=1`} className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold dark:border-zinc-700">Edit event</Link> : null}
            </div>
          </div>
        }
        eyebrow={`EVENT · ${formatDateTime(event.startDate, event.timezone)}`}
        title={editing ? "Edit event" : event.title}
        description={
          event.description ||
          `${event.place}${event.locationAddress ? `, ${event.locationAddress}` : ""}`
        }
      >
        {editing ? <EntityEditForm entity="event" id={event.id} title={event.title} schedule={{ startDate: event.startDate.toISOString(), endDate: event.endDate?.toISOString() ?? null, timezone: event.timezone, place: event.place, locationAddress: event.locationAddress }} /> : null}
        <EventPlaylistEditor
          canManage={canManageEvent && editing}
          canEditSetLists={canManageEvent}
          event={eventData}
          playlistOptions={playlistOptions}
          bandOptions={bandOptions}
        />
      </Dashboard>
    </AppShell>
  );
}

function toEventDetailData(event: EventDetailRecord): EventDetailData {
  return {
    id: event.id,
    title: event.title,
    description: event.description,
    startDate: event.startDate.toISOString(),
    endDate: event.endDate?.toISOString() ?? null,
    place: event.place,
    locationAddress: event.locationAddress,
    playlists: event.eventSetLists.map((item) => {
      const band = item.eventGroupSetLists[0]?.group ?? null;

      return {
        id: item.id,
        setListId: item.setListId,
        title: item.setList.title,
        description: item.setList.description,
        trackCount: item.setList._count.tracks,
        transposedTracks: item.setList.tracks.flatMap((setListTrack) => {
          const transposeSemitones = parseSetListTrackTranspose(
            setListTrack.settings,
          );

          if (
            transposeSemitones === 0 ||
            !canViewStageTrack(item.setList.ownerId, setListTrack.track)
          ) {
            return [];
          }

          const arrangement = parseSetListTrackArrangement(setListTrack.settings);
          const baseKey = arrangement?.key ?? setListTrack.track.key;

          return [{
            id: setListTrack.id,
            title: setListTrack.track.title,
            baseKey,
            key: getTransposedSetListKey(baseKey, transposeSemitones),
            transposeSemitones,
          }];
        }),
        band: band ? { id: band.id, name: band.name } : null,
        orderNumber: item.orderNumber,
      };
    }),
  };
}

function toPlaylistOptions(
  setLists: SetListSummaryRecord[],
): EventPlaylistOptionData[] {
  return setLists.map((setList) => ({
    id: setList.id,
    title: setList.title,
    trackCount: setList._count.tracks,
  }));
}

function formatDateTime(value: Date, timezone: string | null): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone ?? "Asia/Manila",
  }).format(value);
}
