import type { ReactNode } from "react";
import { isEventTimeZone } from "@/lib/music/event-wall-time";

export const newButton = "ml-auto inline-flex h-10 shrink-0 items-center rounded-full bg-[#ed1746] px-4 text-sm font-bold text-white hover:bg-[#d5103c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] dark:hover:bg-[#cf133b]";
export const accent = "text-emerald-800 dark:text-emerald-300";
export const secondary = "text-[13px] leading-5 text-zinc-600 dark:text-zinc-300";
export const focus = "rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] dark:focus-visible:outline-rose-400";

export function BandIcon() {
  return <svg aria-hidden="true" className="size-[1.2em] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2 20v-2a7 5 0 0 1 14 0v2H2Zm14-15a3.5 3.5 0 0 1 0 6.5M18 14q4 1 4 5v1h-3" />
  </svg>;
}

export function LibraryFilters<T extends string>({ labels, value, onChange, children }: {
  labels: readonly T[];
  value: T;
  onChange: (next: T) => void;
  children: ReactNode;
}) {
  return <div className="flex flex-wrap items-center justify-between gap-2">
    <div className="flex max-w-full flex-wrap gap-1.5">
      {labels.map(label => <button key={label} type="button" aria-pressed={label === value} onClick={() => onChange(label)}
        className="min-h-9 rounded-full bg-zinc-100 px-3 text-xs font-semibold hover:bg-zinc-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] aria-pressed:bg-zinc-950 aria-pressed:text-white dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:aria-pressed:bg-white dark:aria-pressed:text-black">
        {label}
      </button>)}
    </div>
    <div className="ml-auto flex items-center gap-2">{children}</div>
  </div>;
}

export function SortControl<T extends string>({ labels, value, onChange }: {
  labels: readonly T[];
  value: T;
  onChange: (value: T) => void;
}) {
  return <label className="relative grid size-9 place-items-center rounded-full bg-zinc-100 hover:bg-zinc-200 focus-within:ring-2 focus-within:ring-[#ed1746] dark:bg-zinc-800 dark:hover:bg-zinc-700">
    <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M5 17V3M1 7l4-4 4 4m6-4v14m-4-4 4 4 4-4"/></svg>
    <select aria-label="Sort order" title={value} className="absolute inset-0 size-full cursor-pointer opacity-0" value={value}
      onChange={event => onChange(labels[event.target.selectedIndex])}>
      {labels.map(label => <option key={label}>{label}</option>)}
    </select>
  </label>;
}

export function calendarDate(value: Date, timezone: string | null) {
  const timeZone = timezone && isEventTimeZone(timezone) ? timezone : "Asia/Manila";
  const format = (options: Intl.DateTimeFormatOptions) => value.toLocaleString("en-US", { timeZone, ...options });
  return {
    month: format({ month: "long", year: "numeric" }),
    shortMonth: format({ month: "short" }),
    day: format({ day: "numeric" }),
    date: format({ month: "short", day: "numeric", year: "numeric" }),
    time: format({ hour: "numeric", minute: "2-digit" }).replace(":00 ", " "),
  };
}
