import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { DismissApprovalButton, DismissAllApprovalMenu } from "@/app/annotation/submissions/_components/dismiss-approval-button";
import { AppShell } from "@/components/shared/app-shell";
import { BackLink } from "@/components/shared/back-link";
import { Dashboard } from "@/components/shared/dashboard";
import { auth } from "@/lib/auth";
import { TrackService } from "@/services/track-service";

export const metadata: Metadata = {
  title: "My submissions | ChordPH",
  description: "Track your chord chart submissions and read admin feedback.",
};

const submissionTabs = [
  { id: "pending", label: "Pending", empty: "You have no charts waiting for review." },
  { id: "approved", label: "Approved", empty: "You have no approval notices." },
  { id: "rejected", label: "Needs changes", empty: "You have no charts that need changes." },
] as const;

const actionClass = "inline-flex items-center rounded-full border border-[#dedede] px-4 py-2 text-[12px] font-bold text-[#444] hover:bg-[#f5f5f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] dark:border-[#38383c] dark:text-[#e4e4e7] dark:hover:bg-[#27272a]";

function submissionsHref(queue: typeof submissionTabs[number]["id"], offset = 0) {
  const params = new URLSearchParams();
  if (queue !== "pending") params.set("queue", queue);
  if (offset) params.set("offset", String(offset));
  return params.size ? `/annotation/submissions?${params}` : "/annotation/submissions";
}

export default async function PersonalSubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ queue?: string | string[]; offset?: string | string[] }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) redirect("/login");

  const params = await searchParams;
  const activeTab = submissionTabs.find((tab) => tab.id === params.queue) ?? submissionTabs[0];
  const rawOffset = typeof params.offset === "string" ? Number(params.offset) : 0;
  const offset = Number.isSafeInteger(rawOffset) && rawOffset >= 0 && rawOffset <= 2_147_483_617 ? rawOffset : 0;
  const submissions = await TrackService.listPersonalChartSubmissions(session.user.id, activeTab.id, offset);

  if (offset > 0 && !submissions.items.length) redirect(submissionsHref(activeTab.id));

  return (
    <AppShell>
      <Dashboard title="My submissions" headerNavigation={<BackLink href="/annotation">Personal chord charts</BackLink>}>
        <nav aria-label="Submission status" className="mb-4 flex items-start justify-between gap-1.5">
          <div className="flex min-w-0 flex-wrap gap-1.5">
          {submissionTabs.map((tab) => (
            <Link key={tab.id} href={submissionsHref(tab.id)}
              aria-current={activeTab.id === tab.id ? "page" : undefined}
              className={`${actionClass.replace("px-4", "px-3 sm:px-4")} min-h-11${activeTab.id === tab.id ? " ring-2 ring-[#ed1746]" : ""}`}
            >
              {tab.label}
            </Link>
          ))}
          </div>
          {activeTab.id === "approved" && submissions.items.length ? <DismissAllApprovalMenu /> : null}
        </nav>
        {activeTab.id === "pending" ? (
          <p className="mb-4 text-[13px] text-[#666] dark:text-[#a1a1aa]">
            Your pending charts stay out of public Browse until approved. You can still open and edit them, add them to your own setlists, and use those setlists in your events or assigned band playlists.
          </p>
        ) : null}
        {submissions.items.length ? (
          <ul className="divide-y divide-[#ececec] rounded-xl border border-[#e4e4e4] dark:divide-[#303034] dark:border-[#303034]">
            {submissions.items.map((item) => (
              <li key={item.id} className="grid min-w-0 gap-3 p-4">
                <div className={`flex items-start justify-between gap-3 ${activeTab.id === "approved" ? "min-w-0" : "flex-wrap"}`}>
                  <div className="min-w-0 flex-1">
                    <Link href={`/track/${item.id}`} className="rounded-sm text-[14px] font-bold break-words hover:text-[#ed1746] focus-visible:outline-2 focus-visible:outline-[#ed1746]">
                      {item.title}
                    </Link>
                    <p className="mt-1 break-words text-[12px] text-[#666] dark:text-[#a1a1aa]">{item.artistName}</p>
                  </div>
                  {activeTab.id === "rejected" || activeTab.id === "pending" ? (
                    <Link href={`/track/${item.id}/annotate`} className={actionClass}>Edit chart</Link>
                  ) : item.noticeId ? (
                    <DismissApprovalButton trackId={item.id} noticeId={item.noticeId} title={item.title} />
                  ) : null}
                </div>
                {item.note ? (
                  <div className="rounded-lg bg-[#f5f5f5] p-3 text-[13px] dark:bg-[#202023]">
                    <p className="font-bold">Admin note</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-[#555] dark:text-[#d4d4d8]">{item.note}</p>
                  </div>
                ) : null}
                {activeTab.id === "rejected" ? (
                  <p className="text-[12px] text-[#666] dark:text-[#a1a1aa]">Make the changes, then reopen the chart to resubmit it for review.</p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="text-[13px] text-[#666] dark:text-[#a1a1aa]">{activeTab.empty}</p>}
        {submissions.previousOffset !== null || submissions.nextOffset !== null ? (
          <nav aria-label="Submission pages" className="mt-4 flex flex-wrap gap-2">
            {submissions.previousOffset !== null ? <Link href={submissionsHref(activeTab.id, submissions.previousOffset)} className={actionClass}>Previous</Link> : null}
            {submissions.nextOffset !== null ? <Link href={submissionsHref(activeTab.id, submissions.nextOffset)} className={actionClass}>Next</Link> : null}
          </nav>
        ) : null}
      </Dashboard>
    </AppShell>
  );
}
