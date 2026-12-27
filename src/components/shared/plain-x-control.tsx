export const plainXControlClass = "inline-flex size-11 max-w-full shrink-0 items-center justify-center rounded-none border-0 bg-transparent p-0 shadow-none transition-opacity hover:bg-transparent hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] dark:focus-visible:outline-[#ff83a2] disabled:cursor-not-allowed disabled:opacity-40";

export function PlainXIcon({ className = "size-5" }: { className?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className}><path d="M6 6l12 12M18 6L6 18" /></svg>;
}
