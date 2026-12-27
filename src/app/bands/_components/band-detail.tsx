"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";

import * as GroupActions from "@/actions/group-actions";
import { BandMemberEmail } from "@/app/bands/_components/band-member-email";
import type {
  GroupInstrument,
  GroupMembershipStatus,
  GroupRole,
} from "@/generated/prisma/client";
import {
  formatGroupInstrument,
  InstrumentSelector,
} from "@/app/bands/_components/instrument-selector";
import { GroupPermissionGuard } from "@/components/shared/membership-guard";
import { showToast } from "@/components/shared/toast";
import { GroupPermission } from "@/lib/groups/permissions";

export type BandDetailData = {
  currentUserRole: GroupRole | null;
  canRevealMemberEmail?: boolean;
  events: {
    eventId: string;
    eventSetListId: string;
    id: string;
    place: string;
    setListId: string;
    setListTitle: string;
    startDate: string;
    title: string;
  }[];
  id: string;
  members: {
    id: string;
    image: string | null;
    instrument: GroupInstrument | null;
    name: string;
    role: GroupRole;
    status: GroupMembershipStatus;
  }[];
  name: string;
};

type BandDetailProps = {
  band: BandDetailData;
};

export function BandDetail({ band }: BandDetailProps) {
  const [isMembersExpanded, setIsMembersExpanded] = useState(false);

  return (
    <div className="grid gap-8">
      <section aria-label="Band members">
        <button
          type="button"
          aria-expanded={isMembersExpanded}
          aria-controls="band-members-panel"
          onClick={() => setIsMembersExpanded((current) => !current)}
          className="flex w-full items-center justify-between gap-4 rounded-xl border border-[#e2e2e2] bg-[#fafafa] px-4 py-3 text-left transition hover:border-[#ed1746]/60 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] dark:border-[#303034] dark:bg-[#18181b] dark:hover:border-[#ed1746]/60 dark:hover:bg-[#202023]"
        >
          <span>
            <span className="block text-[15px] font-bold">Members</span>
            <span className="mt-1 block text-[12px] text-[#717171] dark:text-[#a1a1aa]">
              {band.members.length}{" "}
              {band.members.length === 1 ? "member" : "members"}
            </span>
          </span>
          <span
            aria-hidden="true"
            className={`text-[20px] text-[#717171] transition-transform dark:text-[#a1a1aa] ${
              isMembersExpanded ? "rotate-180" : ""
            }`}
          >
            ⌄
          </span>
        </button>

        {isMembersExpanded ? (
          <div id="band-members-panel" className="mt-4 grid gap-4">
            <div className="flex justify-end">
              <GroupPermissionGuard
                permission={GroupPermission.INVITE_MEMBERS}
                role={band.currentUserRole}
              >
                <AddMemberForm groupId={band.id} />
              </GroupPermissionGuard>
            </div>

            <div className="divide-y divide-[#e9e9e9] border-y border-[#e9e9e9] dark:divide-[#303034] dark:border-[#303034]">
              {band.members.map((member) => (
                <div
                  key={member.id}
                  className="grid gap-3 px-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <MemberAvatar image={member.image} name={member.name} />
                    <span className="min-w-0">
                      {band.canRevealMemberEmail && member.status === "ACCEPTED" ? (
                        <BandMemberEmail groupId={band.id} memberUserId={member.id} name={member.name} />
                      ) : <span className="block truncate text-[15px] font-bold">{member.name}</span>}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <span className="rounded-full bg-[#f1f1f1] px-3 py-1.5 text-[11px] font-bold dark:bg-[#28282c]">
                      {member.instrument
                        ? formatGroupInstrument(member.instrument)
                        : "No instrument"}
                    </span>
                    <span className="rounded-full bg-[#f1f1f1] px-3 py-1.5 text-[11px] font-bold dark:bg-[#28282c]">
                      {formatRole(member.role)}
                    </span>
                    {member.status !== "ACCEPTED" ? (
                      <span className="rounded-full border border-[#ed1746]/30 px-3 py-1.5 text-[11px] font-bold text-[#ed1746]">
                        Pending
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <section className="grid gap-4" aria-label="Band events">
        <div>
          <h2 className="text-[15px] font-bold">Events</h2>
          <p className="mt-1 text-[12px] text-[#717171] dark:text-[#a1a1aa]">
            {band.events.length}{" "}
            {band.events.length === 1 ? "event setlist" : "event setlists"}
          </p>
        </div>

        {band.events.length ? (
          <div className="divide-y divide-[#e9e9e9] border-y border-[#e9e9e9] dark:divide-[#303034] dark:border-[#303034]">
            {band.events.map((event) => (
              <Link
                key={event.id}
                href={`/events/${event.eventId}`}
                className="grid gap-2 px-2 py-4 transition hover:bg-[#f7f7f7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-3 dark:hover:bg-[#202023]"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-bold">
                    {event.title}
                  </span>
                  <span className="mt-1 block truncate text-[12px] text-[#666] dark:text-[#b4b4bc]">
                    {event.setListTitle} · {event.place}
                  </span>
                </span>
                <span className="text-[12px] font-bold text-[#717171] dark:text-[#a1a1aa]">
                  {formatDate(event.startDate)}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[#d9d9d9] px-5 py-10 text-center dark:border-[#3a3a3f]">
            <h2 className="text-[15px] font-bold">No events yet</h2>
            <p className="mx-auto mt-2 max-w-md text-[13px] leading-5 text-[#666] dark:text-[#b4b4bc]">
              Events will appear here after this band is assigned to an event
              setlist.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

function AddMemberForm({ groupId }: { groupId: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [instrument, setInstrument] = useState<GroupInstrument | "">("");
  const [suggestions, setSuggestions] = useState<
    { email: string; name: string }[]
  >([]);
  const [isSuggestionsOpen, setIsSuggestionsOpen] = useState(false);
  const searchSequence = useRef(0);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const query = email.trim().toLowerCase();
    const sequence = searchSequence.current + 1;
    searchSequence.current = sequence;

    if (query.length < 3 || !isSuggestionsOpen) {
      return;
    }

    const timeoutId = window.setTimeout(async () => {
      const result = await GroupActions.searchMemberEmails(groupId, query);

      if (searchSequence.current !== sequence) {
        return;
      }

      setSuggestions(result.ok ? result.data : []);
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [email, groupId, isSuggestionsOpen]);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();

    startTransition(async () => {
      const result = await GroupActions.addMember({
        email,
        groupId,
        instrument,
      });

      if (!result.ok) {
        showToast({
          title: "Member not added",
          description: result.error.message,
          tone: "error",
        });
        return;
      }

      setEmail("");
      setInstrument("");
      setSuggestions([]);
      setIsSuggestionsOpen(false);
      showToast({ title: "Member added", tone: "success" });
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="grid w-full min-w-0 gap-2 sm:w-auto sm:grid-cols-[minmax(180px,240px)_minmax(150px,200px)_auto]"
    >
      <div className="relative min-w-0">
        <input
          required
          maxLength={320}
          type="email"
          role="combobox"
          aria-autocomplete="list"
          aria-controls="member-email-suggestions"
          aria-expanded={isSuggestionsOpen && suggestions.length > 0}
          value={email}
          onFocus={() => setIsSuggestionsOpen(true)}
          onBlur={() => {
            window.setTimeout(() => setIsSuggestionsOpen(false), 100);
          }}
          onChange={(event) => {
            const nextEmail = event.target.value;
            setEmail(nextEmail);
            if (nextEmail.trim().length < 3) {
              setSuggestions([]);
            }
            setIsSuggestionsOpen(true);
          }}
          placeholder="member@example.com"
          className="h-10 w-full rounded-full border border-[#d9d9d9] bg-white px-4 text-[12px] font-medium outline-none transition focus:border-[#ed1746] focus:ring-3 focus:ring-[#ed1746]/10 dark:border-[#3a3a3f] dark:bg-[#202023] dark:focus:border-[#ed1746]"
        />
        {isSuggestionsOpen && suggestions.length > 0 ? (
          <div
            id="member-email-suggestions"
            role="listbox"
            className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-2xl border border-[#dedede] bg-white p-1 shadow-[0_14px_35px_rgba(0,0,0,0.16)] dark:border-[#3a3a3f] dark:bg-[#202023]"
          >
            {suggestions.map((suggestion) => (
              <button
                key={suggestion.email}
                type="button"
                role="option"
                aria-selected={email === suggestion.email}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setEmail(suggestion.email);
                  setSuggestions([]);
                  setIsSuggestionsOpen(false);
                }}
                className="block w-full rounded-xl px-3 py-2 text-left transition hover:bg-[#f4f4f4] focus-visible:outline-2 focus-visible:outline-[#ed1746] dark:hover:bg-[#2a2a2e]"
              >
                <span className="block truncate text-[12px] font-bold">
                  {suggestion.name}
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-[#666] dark:text-[#b4b4bc]">
                  {suggestion.email}
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <InstrumentSelector
        disabled={isPending}
        value={instrument}
        onChange={setInstrument}
      />
      <button
        type="submit"
        disabled={isPending || !email.trim()}
        className="inline-flex h-10 items-center justify-center rounded-full bg-[#ed1746] px-5 text-[12px] font-bold text-white transition hover:bg-[#d90f3b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] disabled:cursor-not-allowed disabled:opacity-55"
      >
        {isPending ? "Adding..." : "Add"}
      </button>
    </form>
  );
}

function MemberAvatar({
  image,
  name,
}: {
  image: string | null;
  name: string;
}) {
  if (image) {
    return (
      <span
        aria-hidden="true"
        className="size-10 shrink-0 rounded-full bg-cover bg-center"
        style={{ backgroundImage: `url(${image})` }}
      />
    );
  }

  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#ed1746] text-[13px] font-black text-white">
      {name.trim().charAt(0).toUpperCase() || "B"}
    </span>
  );
}

function formatRole(role: GroupRole): string {
  return role.toLowerCase().replace(/^\w/, (value) => value.toUpperCase());
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
  }).format(new Date(value));
}
