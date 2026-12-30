"use client";

import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import * as SetListActions from "@/actions/setlist-actions";
import { ShareLinkButton } from "@/components/shared/share-link-button";
import { PlainXIcon, plainXControlClass } from "@/components/shared/plain-x-control";
import { showToast } from "@/components/shared/toast";
import { isEventTimeZone } from "@/lib/music/event-wall-time";
import type { getSharingLinks, getSharingOptions } from "@/services/event-service";

export type SharingOptions = Awaited<ReturnType<typeof getSharingOptions>>;
export type SharingLinks = Awaited<ReturnType<typeof getSharingLinks>>;
type Existing = { id: string; title: string; links: SharingLinks };

const field = "mt-1 block h-11 w-full min-w-0 max-w-full rounded-xl border border-zinc-300 bg-white px-3 text-base font-normal text-zinc-950 focus-visible:outline-2 focus-visible:outline-[#ed1746] dark:border-zinc-700 dark:bg-zinc-900 dark:text-white";
const pill = "rounded-full border border-zinc-300 px-3 py-2 text-xs font-bold hover:border-[#ed1746] focus-visible:outline-2 focus-visible:outline-[#ed1746] dark:border-zinc-700 dark:hover:border-[#ed1746]";

function eventTime(event: SharingOptions["events"][number]): string {
  const zone = event.timezone && isEventTimeZone(event.timezone) ? event.timezone : "UTC";
  return event.startDate.toLocaleString("en-PH", {
    timeZone: zone, month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  });
}

export function SharingStatus({ item, options }: { item: Existing; options: SharingOptions }) {
  const [open, setOpen] = useState(false);
  const names = [...new Set(item.links.flatMap(link => link.eventGroupSetLists.map(a => a.group.name)))];
  const label = names.length ? "Shared with " + names.join(", ") : item.links.length ? "Event linked · No band" : "Only me";
  const color = names.length ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
    : item.links.length ? "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
    : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200";
  return <>
    <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}
      aria-label={item.title + " · " + label + " · Manage sharing"}
      className={"flex max-w-full items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-[#ed1746] " + color}>
      <span className="truncate">{label}</span>
      <span className="shrink-0 underline">{item.links.length ? "Manage" : "Share"}</span>
    </button>
    {open && <SetListDetailsDrawer item={item} options={options} onClose={() => setOpen(false)} />}
  </>;
}

function readDefault(options: SharingOptions, key: string): string {
  try {
    const saved = localStorage.getItem(key);
    return options.bands.find(band => band.id === saved)?.id ?? "";
  } catch {
    return "";
  }
}

export function SetListDetailsDrawer({ item, options, onClose }: {
  item?: Existing;
  options: SharingOptions;
  onClose: () => void;
}) {
  const router = useRouter();
  const titleInput = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const storageKey = "chordph:preferred-band:" + options.userId;
  const [preferred] = useState(() => readDefault(options, storageKey));
  const [band, setBand] = useState(preferred);
  const [remember, setRemember] = useState(Boolean(preferred));
  const [eventId, setEventId] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [removing, setRemoving] = useState("");
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const links = item?.links ?? [];
  const available = [
    ...links.filter(link => !link.eventGroupSetLists.length).map(link => link.event),
    ...options.events.filter(event => !links.some(link => link.event.id === event.id)),
  ];
  const selected = available.find(event => event.id === eventId);
  const sharing = Boolean(band);
  const submitLabel = item ? "Share with band" : sharing ? "Create & share" : "Create setlist";

  useEffect(() => {
    const element = dialog.current;
    if (!element) {
      titleInput.current?.focus({ preventScroll: true });
      titleInput.current?.closest("details")?.scrollIntoView({ block: "nearest" });
      return;
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    return () => {
      element.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  function remove(assignmentId: string): void {
    if (!item || pending) return;
    setError("");
    startTransition(async () => {
      const result = await SetListActions.stopSharing(item.id, assignmentId);
      if (!result.ok) return setError(result.error.message);
      showToast({ title: "Setlist assignment removed", tone: "success" });
      onClose();
    });
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (pending || (item && !band)) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const details = { title: value("title"), description: value("description") };
    if (!item && !details.title) return setError("Enter a setlist name.");
    if (band && !selected && eventId !== "new") return setError("Choose an event.");
    setError("");
    startTransition(async () => {
      const result = band
        ? await SetListActions.shareWithBand({
            source: item ? { setListId: item.id } : details,
            groupId: band,
            target: selected ? { eventId: selected.id } : {
              title: value("eventTitle"), wallTime: value("start"), timezone: zone, place: value("place"),
            },
          })
        : await SetListActions.createNew(details);
      if (!result.ok) return setError(result.error.message);
      try {
        if (remember && band) localStorage.setItem(storageKey, band);
        else if (band && !remember && preferred === band) localStorage.removeItem(storageKey);
      } catch {
        showToast({ title: "Couldn't save this device's band preference", tone: "error" });
      }
      showToast({ title: band ? "Setlist shared with band" : "Private setlist created", tone: "success" });
      onClose();
      if (!item) router.push("/setlists/" + result.data.setListId);
    });
  }

  const form = (
    <form onSubmit={submit}>
      <fieldset disabled={pending} className={"grid min-w-0 grid-cols-1 gap-y-4 text-sm font-semibold" + (item ? "" : " @min-[46rem]:grid-cols-2")}>
        {links.map(link => (
          <div key={link.id} className="grid min-w-0 gap-2 border-b border-zinc-200 pb-3 dark:border-zinc-700">
            <p className="break-words">{link.event.title}</p>
            <p className="break-words text-xs font-normal">{eventTime(link.event)} · {link.event.place}</p>
            {!link.eventGroupSetLists.length && <button className={pill} type="button" onClick={() => setEventId(link.event.id)}>No band · Use this event</button>}
            {link.eventGroupSetLists.map(({ id, group }) => (
              <div key={id} className="grid gap-2">
                <p className="break-words text-emerald-700 dark:text-emerald-300">Shared with {group.name}</p>
                {removing === id ? <>
                  <p className="text-xs font-normal">Remove this assignment? The band keeps event access. Other assignments stay active.</p>
                  <div className="flex flex-wrap gap-2">
                    <button className={pill} type="button" onClick={() => setRemoving("")}>Cancel</button>
                    <button className={pill} type="button" onClick={() => remove(id)}>Confirm removal</button>
                  </div>
                </> : <div className="flex flex-wrap gap-2">
                  <ShareLinkButton iconOnly={false} label="Share band link" path={"/setlists/bands/" + id} title={item?.title ?? link.event.title} />
                  <button className={pill} type="button" onClick={() => setRemoving(id)}>Remove assignment</button>
                </div>}
              </div>
            ))}
          </div>
        ))}
        {!item && <div className="grid min-w-0 grid-cols-1 content-start gap-4 @min-[46rem]:pr-6">
          <label>Setlist name<input ref={titleInput} className={field} name="title" required maxLength={120} placeholder="Sunday worship" /></label>
          <label>Description (optional)<input className={field} name="description" maxLength={1000} /></label>
        </div>}
        <div className={item ? "contents" : "grid min-w-0 grid-cols-1 content-start gap-4 @min-[46rem]:border-l @min-[46rem]:border-zinc-200 @min-[46rem]:pl-6 dark:@min-[46rem]:border-zinc-700"}>
          <label>{item ? "Add band access" : "Share with"}
            <select className={field} required={Boolean(item)} value={band} onChange={event => {
              setBand(event.target.value);
              setRemember(Boolean(preferred) && preferred === event.target.value);
              setError("");
            }}>
              <option value="">{item ? "Choose a band" : "Only me"}</option>
              {options.bands.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select>
          </label>
          {!options.bands.length && <p className="text-xs font-normal">Create or join a band in Bands to share setlists.</p>}
          {band && <>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" className="size-4 accent-[#ed1746]" checked={remember} onChange={event => setRemember(event.target.checked)} />
              Remember this band on this device
            </label>
            <label>Event
              <select className={field} value={eventId} onChange={event => { setEventId(event.target.value); setError(""); }} required>
                <option value="">Choose an event</option>
                <option value="new">+ Create new event</option>
                {available.map(event => <option key={event.id} value={event.id}>{event.title} · {eventTime(event)}</option>)}
              </select>
            </label>
            {selected && <p className="break-words text-xs font-normal">{eventTime(selected)} · {selected.place}</p>}
            {eventId === "new" && <>
              <label>Event name<input className={field} name="eventTitle" required maxLength={120} placeholder="Sunday worship service" /></label>
              <label>Date and time · {zone}<input className={field} name="start" type="datetime-local" required /></label>
              <label>Location<input className={field} name="place" required maxLength={255} /></label>
            </>}
            <p className="text-xs font-normal leading-5 text-zinc-600 dark:text-zinc-300">Band members will see this event and setlist immediately, including future edits.</p>
          </>}
        </div>
        {error && <p role="alert" className="col-span-full text-sm text-red-700 dark:text-red-300">{error}</p>}
        <div className={item ? "contents" : "col-span-full flex flex-wrap justify-end gap-3"}>
          {!item && <button className={pill + " h-11 min-w-24 text-sm"} type="button" onClick={onClose}>Cancel</button>}
          <button disabled={Boolean(item && !band) || Boolean(removing)} type="submit" className="h-11 rounded-full bg-[#ed1746] px-6 text-sm font-bold text-white hover:bg-[#d90f3b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] disabled:opacity-50">
            {pending ? "Saving…" : submitLabel}
          </button>
        </div>
      </fieldset>
    </form>
  );

  if (!item) {
    return (
      <details open className="@container group mb-5 border-b border-zinc-200 pb-5 dark:border-zinc-800">
        <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-xl font-bold focus-visible:outline-2 focus-visible:outline-[#ed1746] [&::-webkit-details-marker]:hidden">
          New setlist
          <svg aria-hidden="true" className="size-5 group-open:rotate-180" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="m4 7 6 6 6-6" />
          </svg>
        </summary>
        <div className="mt-4">{form}</div>
      </details>
    );
  }

  return (
    <dialog ref={dialog} aria-label="Manage sharing"
      onCancel={event => { event.preventDefault(); if (!pending) onClose(); }}
      className="fixed inset-0 m-0 mt-auto max-h-[90dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-zinc-950 shadow-xl backdrop:bg-black/60 sm:ml-auto sm:h-dvh sm:max-h-dvh sm:w-[440px] sm:rounded-l-3xl sm:rounded-tr-none dark:bg-[#171719] dark:text-white">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-black">Manage sharing</h2>
          <p className="mt-1 break-words text-sm">{item.title}</p>
        </div>
        <button type="button" aria-label="Close drawer" className={plainXControlClass} disabled={pending} onClick={onClose}>
          <PlainXIcon />
        </button>
      </div>
      {form}
    </dialog>
  );
}
