"use client";

import { useId, useRef, useState } from "react";
import * as BandMemberEmailActions from "@/actions/band-member-email-actions";

export function BandMemberEmail({ groupId, memberUserId, name, compact = false }: { groupId: string; memberUserId: string; name: string; compact?: boolean }) {
  const resultId = useId();
  const requestRef = useRef(0);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function toggle(): Promise<void> {
    const request = ++requestRef.current;
    setEmail(null); setError(false);
    if (open) { setOpen(false); setLoading(false); return; }
    setOpen(true); setLoading(true);
    try {
      const result = await BandMemberEmailActions.revealMemberEmail(groupId, memberUserId);
      if (request !== requestRef.current) return;
      if (result.ok) setEmail(result.data.email); else setError(true);
    } catch {
      if (request === requestRef.current) setError(true);
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }

  return (
    <span className="block min-w-0">
      <button type="button" aria-expanded={open} aria-controls={resultId} aria-label={`${open ? "Hide" : "Show"} email for ${name}`} onClick={() => void toggle()} className={`block max-w-full break-words rounded-sm text-left font-bold underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] ${compact ? "text-[13px]" : "text-[15px]"}`}>{name}</button>
      <span id={resultId} hidden={!open} className="mt-1 break-all text-xs text-[#666] dark:text-[#a1a1aa]" role="status">
        {open ? loading ? "Loading email…" : error ? "Email unavailable" : email : null}
      </span>
    </span>
  );
}
