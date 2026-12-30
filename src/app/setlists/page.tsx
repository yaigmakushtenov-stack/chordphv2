import { getSharingLinks, getSharingOptions } from "@/services/event-service";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { SetListLibrary } from "@/app/setlists/_components/setlist-library";
import { BandSetListLibrary } from "@/app/setlists/_components/band-setlist-library";
import { AppShell } from "@/components/shared/app-shell";
import { auth } from "@/lib/auth";
import {
  SetListService,
  type SetListSummaryRecord,
} from "@/services/setlist-service";
import type { SetListSummaryData } from "@/types/setlist";

export const metadata: Metadata = {
  title: "Setlists | ChordPH",
  description: "Create and organize track setlists for practice and performance.",
};

export default async function SetListsPage() {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user?.id) {
    redirect("/login");
  }

  const [personalSetLists, options, bandSetLists] = await Promise.all([
    SetListService.listSetListsForUser(session.user.id),
    getSharingOptions(session.user.id),
    SetListService.listBandSetListsForUser(session.user.id),
  ]);
  const links = await getSharingLinks(session.user.id, personalSetLists.map(item => item.id));
  const setLists = personalSetLists.map(item => ({
    ...toSetListSummaryData(item),
    links: links.filter(link => link.setListId === item.id),
  }));

  return (
    <AppShell mobileDocumentScroll>
      <SetListLibrary options={options} items={setLists}>
        <BandSetListLibrary items={bandSetLists} />
      </SetListLibrary>
    </AppShell>
  );
}

function toSetListSummaryData(
  setList: SetListSummaryRecord,
): SetListSummaryData {
  return {
    id: setList.id,
    title: setList.title,
    description: setList.description,
    trackCount: setList._count.tracks,
    updatedAt: setList.updatedAt.toISOString(),
  };
}
