import { SharingStatus } from "@/app/setlists/_components/setlist-details-drawer";
import { getSharingLinks, getSharingOptions } from "@/services/event-service";
import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { SetListEditor } from "@/app/setlists/_components/setlist-editor";
import { EntityEditForm } from "@/components/shared/entity-edit-form";
import { AppShell } from "@/components/shared/app-shell";
import { BackLink } from "@/components/shared/back-link";
import { Dashboard } from "@/components/shared/dashboard";
import { PracticeResumeTracker } from "@/components/shared/practice-resume-tracker";
import { SetListOptions } from "@/app/setlists/_components/setlist-options";
import { auth } from "@/lib/auth";
import {
  getTransposedSetListKey,
  parseSetListTrackArrangement,
  parseSetListTrackTranspose,
} from "@/lib/setlists/setlist-track-settings";
import { SetListService } from "@/services/setlist-service";
import type { SetListDetailData } from "@/types/setlist";

export const metadata: Metadata = {
  title: "Edit Setlist | ChordPH",
  description: "Organize tracks in a ChordPH setlist.",
};

export default async function SetListPage({
  params,
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
  params: Promise<{ setListId: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user?.id) {
    redirect("/login");
  }

  const { setListId } = await params;
  const [setList, options, links] = await Promise.all([
    SetListService.getSetListForOwner(session.user.id, setListId),
    getSharingOptions(session.user.id),
    getSharingLinks(session.user.id, [setListId]),
  ]);

  if (!setList) {
    notFound();
  }

  const editing = (await searchParams).edit === "1";
  const data: SetListDetailData = {
    id: setList.id,
    title: setList.title,
    description: setList.description,
    updatedAt: setList.updatedAt.toISOString(),
    tracks: setList.tracks.map((item) => {
      const arrangement = parseSetListTrackArrangement(item.settings);
      const transposeSemitones = parseSetListTrackTranspose(item.settings);
      const baseKey = arrangement?.key ?? item.track.key;
      const isOwnerTrack = item.track.ownerId === session.user.id;
      const isPublicTrack =
        item.track.visibilityStatus === "PUBLIC" &&
        item.track.publicityStatus === "APPROVED";
      const isViewable = isOwnerTrack || isPublicTrack;

      return {
        id: item.id,
        trackId: isViewable ? item.track.id : null,
        title: isViewable ? item.track.title : "Unavailable track",
        artistName: isViewable
          ? item.track.artistName
          : "This track is no longer public",
        key: isViewable
          ? getTransposedSetListKey(baseKey, transposeSemitones)
          : "—",
        baseKey: isViewable ? baseKey : "—",
        transposeSemitones: isViewable ? transposeSemitones : 0,
        tuning: isViewable ? (arrangement?.tuning ?? item.track.tuning) : "—",
        arrangementLabel: isViewable ? (arrangement?.label || null) : null,
        isSetListCopy: item.track.visibilityStatus === "SETLIST_ONLY",
        isOwnerTrack,
        isPublicTrack,
        orderNumber: item.orderNumber,
      };
    }),
  };

  return (
    <AppShell documentScroll>
      <PracticeResumeTracker
        item={{
          href: `/setlists/${data.id}`,
          id: data.id,
          key: data.tracks.find((track) => track.trackId)?.key ?? null,
          subtitle: `${data.tracks.length} ${data.tracks.length === 1 ? "track" : "tracks"}`,
          tempo: null,
          title: data.title,
          type: "setlist",
        }}
      />
      <Dashboard
        documentScroll
        headerNavigation={
          <div className="flex items-center justify-between gap-3">
            <BackLink href={editing ? `/setlists/${data.id}` : "/setlists"}>{editing ? "Back to setlist" : "All setlists"}</BackLink>
            {!editing ? <SetListOptions request={{ kind: "personal", id: data.id }} setList={data} sharing={{ options, links }} /> : null}
          </div>
        }
        title={editing ? "Edit setlist" : data.title}
        compactTitle
        titleAction={
          !editing && data.tracks.some((track) => track.trackId) ? (
            <Link href={`/setlists/${data.id}/stage`} aria-label={`Open ${data.title} in stage view`} title="Stage view · Medley" className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[#ed1746] text-white transition hover:bg-[#d90f3b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746]">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="size-4"><path d="M8 4v16l13-8Z" /></svg>
            </Link>
          ) : null
        }
      >
        <div className="mb-3 min-w-0"><SharingStatus item={{ id: data.id, title: data.title, links }} options={options} /></div>
        {editing ? <div className="mb-5 grid gap-4"><p className="text-sm text-zinc-600 dark:text-zinc-300">Changes to this setlist also affect events and bands that use it. Song actions save immediately; Cancel only discards unsaved name and description changes.</p><EntityEditForm entity="setlist" id={data.id} title={data.title} description={data.description ?? ""} /><Link href={`/setlists/${data.id}/tracks?returnTo=edit`} className="w-fit rounded-full bg-[#ed1746] px-4 py-2.5 text-sm font-semibold text-white">+ Add songs</Link></div> : null}
        <SetListEditor canEditArrangements isEditing={editing} key={`${data.updatedAt}:${data.tracks.map((track) => track.id).join(",")}`} setList={data}
          emptyAction={editing ? null : <Link href={`/setlists/${data.id}/tracks`} className="inline-flex h-10 items-center justify-center rounded-full bg-[#ed1746] px-5 text-[12px] font-bold text-white transition hover:bg-[#d90f3b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746]">+ Add tracks</Link>}
        />
      </Dashboard>
    </AppShell>
  );
}
