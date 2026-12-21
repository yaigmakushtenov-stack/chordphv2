import Link from "next/link";

export function SongNavigationControl({ direction, song }: { direction: "previous" | "next"; song?: { href: string; title: string } }) {
  const previous = direction === "previous";
  const style = "hover:bg-current/5 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#ed1746]";
  const label = previous ? "Previous" : "Next";
  const content = previous ? <span aria-hidden="true" className="text-base leading-none">&larr;</span> : <span aria-hidden="true" className="text-base leading-none">&rarr;</span>;
  return song ? <Link href={song.href} title={`${label}: ${song.title}`} aria-label={`${label} song: ${song.title}`} className={style}>{content}</Link> : <span aria-disabled="true" aria-label={`No ${direction} song`} className="opacity-35">{content}</span>;
}
