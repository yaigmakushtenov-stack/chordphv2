import Link from "next/link";
import { useState } from "react";
import { accent, BandIcon, calendarDate, focus, secondary } from "@/components/shared/library-controls";
import type { SetListSummaryData } from "@/types/setlist";
import type { SharingLinks } from "./setlist-details-drawer";

export type OwnedSetList = SetListSummaryData & { links: SharingLinks };
type Schedule = {
  event: { id: string; title: string; startDate: Date; timezone: string | null };
  group: { id: string; name: string } | null;
  href?: string;
};
export type LibraryRow = {
  id: string;
  title: string;
  tracks: number;
  updated: number;
  owner?: OwnedSetList;
  href: string;
  dates: Schedule[];
};

type Manage = (item: OwnedSetList) => void;

function groupRows(rows: LibraryRow[]) {
  const groups = new Map<string, { title: string; rows: LibraryRow[] }>();
  for (const row of rows) {
    const byBand = new Map<string, Schedule[]>();
    if (!row.dates.length) byBand.set("private", []);
    for (const date of row.dates) {
      const key = date.group?.id ?? "unassigned";
      const dates = byBand.get(key) ?? [];
      dates.push(date);
      byBand.set(key, dates);
    }
    for (const [key, dates] of byBand) {
      const title = dates[0]?.group?.name ?? (dates.length ? "No band assigned" : "Only me");
      const group: { title: string; rows: LibraryRow[] } = groups.get(key) ?? { title, rows: [] };
      group.rows.push({ ...row, dates, href: row.href.startsWith("/setlists/bands/") ? dates[0]?.href ?? row.href : row.href });
      groups.set(key, group);
    }
  }
  return groups;
}

export function BandSetListLibrary({ rows, compact, manage }: { rows: LibraryRow[]; compact: boolean; manage: Manage }) {
  function list(items: LibraryRow[]) {
    return <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
      {items.map(row => <SetListRow key={row.id} row={row} compact={compact} manage={manage} />)}
    </ul>;
  }

  if (compact) return list(rows);
  return <div className="grid gap-4">
    {Array.from(groupRows(rows), ([id, group]) => (
      <details key={id} open className="group min-w-0">
        <summary className={focus + " flex min-h-11 cursor-pointer list-none items-center gap-2 border-b border-zinc-200 py-2 text-lg font-bold dark:border-zinc-800 [&::-webkit-details-marker]:hidden " +
          (id === "private" ? "text-zinc-600 dark:text-zinc-300" : id === "unassigned" ? "text-amber-800 dark:text-amber-300" : accent)}>
          {id !== "private" && id !== "unassigned" && <BandIcon />}
          <span className="min-w-0 break-words">{group.title}</span>
          <svg aria-hidden="true" className="ml-auto size-5 shrink-0 group-open:rotate-180" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m4 7 6 6 6-6" /></svg>
        </summary>
        {list(group.rows)}
      </details>
    ))}
  </div>;
}

function SetListRow({ row, compact, manage }: { row: LibraryRow; compact: boolean; manage: Manage }) {
  const [open, setOpen] = useState(false);
  const { owner, dates } = row;
  const count = row.tracks + (row.tracks === 1 ? " track" : " tracks");
  const groups = new Map(dates.map(date => [date.group?.id, date.group?.name]));
  const label = Array.from(groups.values(), name => name ?? "No band assigned").join(", ") || "Only me";
  const bandLabel = <span className={"inline-flex items-center gap-1 " + (dates.some(date => date.group) ? accent : "")}>
    {dates.some(date => date.group) && <BandIcon />}{label}
  </span>;
  return <li className="flex min-w-0 items-start gap-2 py-3">
    <div className="min-w-0 flex-1 break-words">
      <Link className={focus + " block py-0.5 text-base font-bold hover:text-[#ed1746] dark:hover:text-rose-400"} href={row.href}>{row.title}</Link>
      <div className={secondary}>
        {(compact || !dates.length) && <div className="flex flex-wrap items-center gap-x-2">
          {count} · {owner ? <button className={focus + " flex min-h-8 items-center text-left hover:underline"} onClick={() => manage(owner)}>{bandLabel}</button> : bandLabel}
        </div>}
        {dates.map(({ event, group, href }) => {
          const when = calendarDate(event.startDate, event.timezone);
          return <Link key={event.id + ":" + group?.id} href={href ?? "/events/" + event.id}
            className={focus + " block py-0.5 hover:underline"}>
            {!compact && count + " · "}{when.date} · {when.time}
            {event.title !== row.title && <span className="block">{event.title}</span>}
            {compact && groups.size > 1 && <span> · {group?.name ?? "No band assigned"}</span>}
          </Link>;
        })}
      </div>
      {open && <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold" onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}>
        {owner && <>
          <Link className={focus + " bg-zinc-100 p-3 dark:bg-zinc-800"} href={"/setlists/" + row.id + "?edit=1"}>Edit setlist</Link>
          <button className={focus + " bg-zinc-100 p-3 dark:bg-zinc-800"} onClick={() => { setOpen(false); manage(owner); }}>Manage sharing</button>
        </>}
        {dates.map(({ event, group }) => <Link key={event.id + ":" + group?.id} className={focus + " bg-zinc-100 p-3 dark:bg-zinc-800"} href={"/events/" + event.id}>Event · {event.title}</Link>)}
      </div>}
    </div>
    <button type="button" aria-label={"Options for " + row.title} aria-expanded={open} className={focus + " grid size-10 shrink-0 place-items-center tracking-widest hover:bg-zinc-100 dark:hover:bg-zinc-800"}
      onClick={() => setOpen(!open)} onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}>•••</button>
  </li>;
}
