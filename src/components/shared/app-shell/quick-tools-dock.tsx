"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const dockPages = ["/", "/browse", "/annotation", "/setlists", "/bands", "/events", "/offline"];

const tools = [
  { href: "/", label: "Home", path: "m4 11 8-7 8 7M6 10v10h12V10", kind: null },
  { href: "/annotation", label: "Songs", path: "M5 4h14v16H5zM9 4v16M12 8h4M12 12h4", kind: "chart" },
  { href: "/setlists", label: "Setlists", path: "M9 6h11M9 12h11M9 18h11M4 6l.8.8L6.5 5M4 12l.8.8L6.5 11M4 18l.8.8L6.5 17", kind: "setlist" },
  { href: "/events", label: "Events", path: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM8 3v4M16 3v4M3 10h18", kind: null },
  { href: "/offline", label: "Offline", path: "M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5", kind: null },
] as const;

type DownloadKind = "chart" | "setlist" | null;

type QuickToolsDockProps = {
  offlineFilter?: DownloadKind;
  onOfflineFilter?: (kind: DownloadKind) => void;
};

export function QuickToolsDock({ offlineFilter, onOfflineFilter }: QuickToolsDockProps) {
  const pathname = usePathname();
  if (!dockPages.includes(pathname)) return null;

  return (
    <div className={`shrink-0 lg:hidden ${pathname === "/" ? "h-[env(safe-area-inset-bottom,0px)] md:h-24" : "h-[calc(6rem+env(safe-area-inset-bottom,0px))]"}`}>
      <nav
        aria-label="Quick tools"
        style={{ bottom: "calc(var(--music-player-height, 0px) + 0.75rem + env(safe-area-inset-bottom, 0px))" }}
        className="fixed left-1/2 z-30 grid w-[calc(100%_-_1.5rem)] max-w-[460px] -translate-x-1/2 grid-cols-5 gap-1 rounded-2xl border border-[#dedede] bg-white/95 p-2 shadow-[0_16px_50px_rgba(0,0,0,0.2)] backdrop-blur dark:border-[#343438] dark:bg-[#18181b]/95"
      >
        {tools.map((tool) => {
          const disabled = !!onOfflineFilter && tool.href === "/events";
          const active = onOfflineFilter ? !disabled && tool.href !== "/" && tool.kind === offlineFilter : pathname === tool.href;
          const className = `flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl px-1 py-2 text-[10px] font-bold transition focus-visible:outline-2 focus-visible:outline-[#ed1746] disabled:opacity-50 ${
            active
              ? "bg-[#fff0f3] text-[#bd1038] dark:bg-[#40131f] dark:text-[#ff88a1]"
              : "text-[#5f5f5f] hover:bg-[#f2f2f2] hover:text-[#ed1746] dark:text-[#c4c4cc] dark:hover:bg-[#28282c] dark:hover:text-[#fb7185]"
          }`;
          const props = { className, "aria-current": active ? "page" : undefined } as const;
          const content = (
            <>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="size-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d={tool.path} />
              </svg>
              <span>{tool.label}</span>
            </>
          );

          if (onOfflineFilter) {
            return (
              <button key={tool.href} type="button" {...props} disabled={disabled}
                aria-label={disabled ? "Events (internet required)" : tool.href === "/" ? "Home (offline library)" : undefined}
                onClick={() => onOfflineFilter(tool.kind)}>
                {content}
              </button>
            );
          }

          if (pathname === "/offline" || tool.href === "/offline") {
            return <a key={tool.href} href={tool.href} {...props}>{content}</a>;
          }

          return <Link key={tool.href} href={tool.href} {...props}>{content}</Link>;
        })}
      </nav>
    </div>
  );
}
