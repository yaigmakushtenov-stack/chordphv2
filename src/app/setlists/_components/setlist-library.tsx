"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Dashboard } from "@/components/shared/dashboard";
import { LibraryFilters, SortControl, newButton, focus } from "@/components/shared/library-controls";
import type { BandSetListSummaryRecord } from "@/services/setlist-service";
import { BandSetListLibrary, type OwnedSetList, type LibraryRow } from "./band-setlist-library";
import { SetListDetailsDrawer, type SharingOptions } from "./setlist-details-drawer";

const filters = ["All", "My Setlists", "Band Setlists"] as const;
const sorts = ["Recently updated", "Name A-Z", "Name Z-A"] as const;
type Filter = typeof filters[number];
type Sort = typeof sorts[number];
type Props = {
  items: OwnedSetList[];
  options: SharingOptions;
  assignments: BandSetListSummaryRecord[];
};

function collectRows(items: OwnedSetList[], assignments: BandSetListSummaryRecord[], filter: Filter, sort: Sort) {
  const rows = new Map<string, LibraryRow>();
  const owned = new Map(items.map(item => [item.id, item]));
  if (filter !== "Band Setlists") {
    for (const item of items) {
      rows.set(item.id, {
        id: item.id, title: item.title, tracks: item.trackCount, updated: Date.parse(item.updatedAt),
        owner: item, href: "/setlists/" + item.id,
        dates: item.links.flatMap<LibraryRow["dates"][number]>(({ event, eventGroupSetLists }) =>
          eventGroupSetLists.length
            ? eventGroupSetLists.map(({ group }) => ({ event, group }))
            : [{ event, group: null }]),
      });
    }
  }
  if (filter !== "My Setlists") {
    for (const { id, setList, event, group } of assignments) {
      const href = "/setlists/bands/" + id;
      const row: LibraryRow = rows.get(setList.id) ?? {
        id: setList.id, title: setList.title, tracks: setList._count.tracks,
        updated: setList.updatedAt.getTime(), owner: owned.get(setList.id), href, dates: [],
      };
      const match = row.dates.find(date => date.event.id === event.id && date.group?.id === group.id);
      if (match) match.href = href;
      else row.dates.push({ event, group, href });
      rows.set(row.id, row);
    }
  }
  return Array.from(rows.values()).sort((a, b) => {
    if (sort === "Recently updated") return b.updated - a.updated;
    return a.title.localeCompare(b.title) * (sort === "Name A-Z" ? 1 : -1);
  });
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("chordph:view", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("chordph:view", listener);
  };
}

export function SetListLibrary({ items, options, assignments }: Props) {
  const [filter, setFilter] = useState<Filter>("All");
  const [sort, setSort] = useState<Sort>("Recently updated");
  const [drawer, setDrawer] = useState<OwnedSetList | null>(null);
  const [creating, setCreating] = useState(false);
  const newButtonRef = useRef<HTMLButtonElement>(null);

  function closeCreation(): void {
    setCreating(false);
    requestAnimationFrame(() => newButtonRef.current?.focus());
  }

  const key = "chordph:setlist-view:" + options.userId;
  const [fallback, setFallback] = useState<boolean | null>(null);
  const compact = useSyncExternalStore(subscribe, () => {
    if (fallback !== null) return fallback;
    try { return localStorage.getItem(key) === "compact"; }
    catch { return false; }
  }, () => false);

  function switchView(): void {
    try {
      localStorage.setItem(key, compact ? "groups" : "compact");
      setFallback(null);
      window.dispatchEvent(new Event("chordph:view"));
    } catch {
      setFallback(!compact);
    }
  }

  const rows = useMemo(() => collectRows(items, assignments, filter, sort), [items, assignments, filter, sort]);
  return <Dashboard title="Setlists" mobileDocumentScroll
    titleAction={!creating && <button ref={newButtonRef} type="button" className={newButton} onClick={() => setCreating(true)} aria-label="New setlist">+ New</button>}
    toolbar={<LibraryFilters labels={filters} value={filter} onChange={setFilter}>
      <button type="button" className={focus + " flex min-h-9 items-center gap-1.5 px-2 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800"}
        onClick={switchView} aria-label={compact ? "Switch to band groups" : "Switch to compact list"}>
        <svg className="size-4" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d={compact ? "M2 4h16M2 10h16M2 16h16" : "M2 3h16M6 7h12M2 13h16M6 17h12"} />
        </svg>
        {compact ? "Compact" : "Grouped"}
      </button>
      <SortControl labels={sorts} value={sort} onChange={setSort} />
    </LibraryFilters>}>
    {creating && <SetListDetailsDrawer options={options} onClose={closeCreation} />}
    {rows.length ? <BandSetListLibrary rows={rows} compact={compact} manage={setDrawer} /> : !creating &&
      <p className="py-10 text-center text-sm text-zinc-600 dark:text-zinc-300">
        {filter === "Band Setlists" ? "No setlists assigned to your bands yet." : "Use + New to create your first setlist."}
      </p>}
    {drawer && <SetListDetailsDrawer item={drawer} options={options} onClose={() => setDrawer(null)} />}
  </Dashboard>;
}
