"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import * as EventActions from "@/actions/event-actions";
import * as SetListActions from "@/actions/setlist-actions";
import { fromEventWallTime, isEventTimeZone, toEventWallTime } from "@/lib/music/event-wall-time";
import { showToast } from "./toast";

type EventSchedule = { startDate: string; endDate: string | null; timezone: string | null; place: string; locationAddress: string | null };

export function EntityEditForm({ entity, id, title, description = "", schedule }: { entity: "event" | "setlist"; id: string; title: string; description?: string; schedule?: EventSchedule }) {
  const router = useRouter();
  const href = entity === "event" ? `/events/${id}` : `/setlists/${id}`;
  const [name, setName] = useState(title);
  const [summary, setSummary] = useState(description);
  const initialZone = schedule?.timezone && isEventTimeZone(schedule.timezone) ? schedule.timezone : "UTC";
  const initialStart = schedule ? toEventWallTime(new Date(schedule.startDate), initialZone) : "";
  const initialEnd = schedule?.endDate ? toEventWallTime(new Date(schedule.endDate), initialZone) : "";
  const [timezone, setTimezone] = useState(initialZone);
  const [starts, setStarts] = useState(initialStart);
  const [ends, setEnds] = useState(initialEnd);
  const [place, setPlace] = useState(schedule?.place ?? "");
  const [address, setAddress] = useState(schedule?.locationAddress ?? "");
  const [pending, startTransition] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);

  function save(event: FormEvent) {
    event.preventDefault();
    const zone = timezone.trim();
    const scheduleChanged = schedule && (zone !== initialZone || starts !== initialStart || ends !== initialEnd || place !== schedule.place || address !== (schedule.locationAddress ?? ""));
    const startDate = scheduleChanged ? (zone === initialZone && starts === initialStart ? new Date(schedule.startDate) : fromEventWallTime(starts, zone)) : null;
    const endDate = scheduleChanged && ends ? (zone === initialZone && ends === initialEnd && schedule.endDate ? new Date(schedule.endDate) : fromEventWallTime(ends, zone)) : null;
    if (scheduleChanged && (!startDate || (ends && !endDate) || (endDate && endDate <= startDate))) {
      showToast({ title: "Check the event dates", description: "Use a valid timezone and local time. End must be after start.", tone: "error" });
      return;
    }
    startTransition(async () => {
      const result = entity === "event" ? await EventActions.saveDetails({ eventId: id, title: name, schedule: scheduleChanged && startDate ? { startDate: startDate.toISOString(), endDate: endDate?.toISOString() ?? null, timezone: zone, place, locationAddress: address } : undefined }) : await SetListActions.saveDetails({ setListId: id, title: name, description: summary });
      if (!result.ok) { showToast({ title: "Changes not saved", description: result.error.message, tone: "error" }); return; }
      showToast({ title: "Details saved", tone: "success" });
      router.push(href);
      router.refresh();
    });
  }

  function remove() {
    startTransition(async () => {
      const result = entity === "event" ? await EventActions.deleteEvent(id) : await SetListActions.deleteSetList(id);
      if (!result.ok) { showToast({ title: "Not deleted", description: result.error.message, tone: "error" }); return; }
      router.push(entity === "event" ? "/events" : "/setlists");
      router.refresh();
    });
  }

  const field = "w-full scroll-m-4 rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-base text-zinc-900 focus-visible:outline-2 focus-visible:outline-[#ed1746] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";
  return (
    <form onSubmit={save} aria-busy={pending} className="grid gap-4 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <label className="grid gap-2 text-sm font-semibold">Name
        <input className={field} value={name} maxLength={120} required onChange={(event) => setName(event.target.value)} />
      </label>
      {schedule ? <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid min-w-0 gap-2 text-sm font-semibold">Starts
          <input className={field} value={starts} type="datetime-local" required onChange={(event) => setStarts(event.target.value)} />
        </label>
        <label className="grid min-w-0 gap-2 text-sm font-semibold">Ends (optional)
          <input className={field} value={ends} type="datetime-local" onChange={(event) => setEnds(event.target.value)} />
        </label>
        <label className="grid gap-2 text-sm font-semibold sm:col-span-2">Time zone
          <input className={field} value={timezone} placeholder="Asia/Manila" required aria-describedby="event-timezone-help" onChange={(event) => setTimezone(event.target.value)} />
          <span id="event-timezone-help" className="font-normal text-zinc-600 dark:text-zinc-300">Use a region name such as Asia/Manila or UTC. Changing zones keeps the displayed times and changes when the event takes place.</span>
        </label>
        <label className="grid gap-2 text-sm font-semibold">Venue
          <input className={field} value={place} maxLength={255} required onChange={(event) => setPlace(event.target.value)} />
        </label>
        <label className="grid gap-2 text-sm font-semibold">Address (optional)
          <input className={field} value={address} maxLength={255} onChange={(event) => setAddress(event.target.value)} />
        </label>
      </div> : null}
      {entity === "setlist" ? <label className="grid gap-2 text-sm font-semibold">Description
        <textarea className={field} value={summary} rows={3} maxLength={1000} onChange={(event) => setSummary(event.target.value)} />
      </label> : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {!pending ? <Link href={href} className="rounded-full px-4 py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#ed1746]">Cancel</Link> : null}
        <button disabled={pending || !name.trim()} className="rounded-full bg-[#ed1746] px-4 py-2.5 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-[#ed1746] disabled:opacity-50" type="submit">{pending ? "Working…" : "Save details"}</button>
      </div>
      <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
        {confirmDelete ? <div className="grid gap-2" role="group" aria-label="Confirm permanent deletion">
          <p className="text-sm">{entity === "setlist" ? "This deletes the setlist and removes it from any events that use it. It does not delete your songs." : "This permanently deletes the event. Its setlists stay in your library."}</p>
          <div className="flex gap-3"><button type="button" disabled={pending} onClick={() => setConfirmDelete(false)}>Keep {entity}</button><button type="button" className="font-semibold text-red-700 dark:text-red-300" disabled={pending} onClick={remove}>Confirm delete</button></div>
        </div> : <button disabled={pending} onClick={() => setConfirmDelete(true)} type="button" className="text-sm font-semibold text-red-700 focus-visible:outline-2 dark:text-red-300">Delete {entity}</button>}
      </div>
    </form>
  );
}
