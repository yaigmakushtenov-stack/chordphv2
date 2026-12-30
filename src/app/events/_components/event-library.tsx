"use client";

import Link from "next/link";
import { useState } from "react";
import { Dashboard } from "@/components/shared/dashboard";
import { accent, BandIcon, calendarDate, focus, LibraryFilters, newButton, secondary, SortControl } from "@/components/shared/library-controls";

type EventLibraryItem = {
  id: string;
  title: string;
  bands: string[];
  startDate: string;
  timezone: string | null;
  place: string;
  locationAddress: string | null;
  setListCount: number;
  isOwner: boolean;
};

const filters = ["All", "My Events", "Band Events"] as const;
const sorts = ["Soonest first", "Latest first", "Name A-Z"] as const;

export function EventLibrary({ items }: { items: EventLibraryItem[] }) {
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const [sort, setSort] = useState<typeof sorts[number]>("Soonest first");
  const events = items.filter(item => filter === "All" || (filter === "My Events" ? item.isOwner : item.bands.length > 0 || !item.isOwner));
  events.sort((a, b) => {
    if (sort === "Name A-Z") return a.title.localeCompare(b.title);
    return a.startDate.localeCompare(b.startDate) * (sort === "Soonest first" ? 1 : -1);
  });
  const months = new Map<string, EventLibraryItem[]>();
  for (const event of events) {
    const label = sort === "Name A-Z" ? "All dates" : calendarDate(new Date(event.startDate), event.timezone).month;
    const group = months.get(label) ?? [];
    group.push(event);
    months.set(label, group);
  }

  return <Dashboard mobileDocumentScroll title="Events"
    titleAction={<Link className={newButton} href="/events/new" aria-label="New event">+ New</Link>}
    toolbar={<LibraryFilters labels={filters} value={filter} onChange={setFilter}>
      <SortControl labels={sorts} value={sort} onChange={setSort} />
    </LibraryFilters>}>
    {!events.length && <p className={secondary + " py-10 text-center"}>
      {filter === "Band Events" ? "No band events yet." : "Use + New to schedule your first event."}
    </p>}
    <div className="grid gap-6">
      {Array.from(months, ([month, group]) => <section key={month} className="min-w-0">
        <h2 className="mb-3 text-lg font-bold">{month}</h2>
        <div className="grid gap-3 xl:grid-cols-2">
          {group.map(item => <EventCard key={item.id} item={item} showYear={sort === "Name A-Z"} />)}
        </div>
      </section>)}
    </div>
  </Dashboard>;
}

function EventCard({ item, showYear }: { item: EventLibraryItem; showYear: boolean }) {
  const when = calendarDate(new Date(item.startDate), item.timezone);
  return <article className="flex min-w-0 items-start rounded-2xl border border-zinc-200 bg-zinc-50 transition hover:border-zinc-400 dark:border-zinc-800 dark:bg-[#202023] dark:hover:border-zinc-600">
    <Link href={"/events/" + item.id} className={focus + " flex min-w-0 flex-1 items-center py-4 pr-2"}>
      <time dateTime={item.startDate} className="grid w-16 shrink-0 justify-items-center sm:w-20">
        <span className="text-xs font-extrabold uppercase tracking-wider text-[#c81039] dark:text-[#ff5075]">{when.shortMonth}</span>
        <span className="text-2xl font-black tabular-nums sm:text-3xl">{when.day}</span>
        {showYear && <span className={secondary}>{when.month.slice(-4)}</span>}
      </time>
      <span className="grid min-w-0 flex-1 gap-1 break-words border-l border-zinc-300 pl-3 sm:pl-5 dark:border-zinc-700">
        <span className="text-base font-bold leading-tight">{item.title}</span>
        <span className={secondary}>{item.setListCount} {item.setListCount === 1 ? "setlist" : "setlists"} · {when.time}</span>
        <span className={secondary}>{item.place}{item.locationAddress && " · " + item.locationAddress}</span>
        {item.bands.length > 0 && <span className={accent + " flex items-center gap-1.5 text-[13px] font-semibold"}>
          <BandIcon /><span className="min-w-0">{item.bands.join(", ")}</span>
        </span>}
      </span>
    </Link>
    {item.isOwner && <Link href={"/events/" + item.id + "?edit=1"} aria-label={"Edit event " + item.title}
      className={focus + " mr-1 mt-1 grid size-10 shrink-0 place-items-center text-zinc-500 hover:text-[#ed1746] dark:text-zinc-300 dark:hover:text-rose-400"}>
      <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="m4 16 13-13 4 4-13 13-5 1zM14 6l4 4"/></svg>
    </Link>}
  </article>;
}
