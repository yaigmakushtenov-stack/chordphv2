import Link from "next/link";
import { headers } from "next/headers";
import type { ReactNode } from "react";

import {
  AppMenuProvider,
  LeftLibraryPanel,
  MobileMenuButton,
} from "@/components/shared/app-shell/left-library-panel";
import { QuickToolsDock } from "@/components/shared/app-shell/quick-tools-dock";
import { StickyMusicPlayer } from "@/components/shared/app-shell/sticky-music-player";
import { MobileAutoHideHeader } from "@/components/shared/app-shell/mobile-auto-hide-header";
import { NotificationButton } from "@/components/shared/notifications";
import { AndroidPushRegistration } from "@/components/shared/notifications/android-push-registration";
import { ToastProvider } from "@/components/shared/toast";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { OfflineAccountProvider } from "@/components/shared/offline/offline-account-provider";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { listChartReviewBellItems } from "@/services/chart-review-notification-service";
import { TrackService } from "@/services/track-service";

type AppShellProps = {
  children: ReactNode;
  documentScroll?: boolean;
  focusMode?: boolean;
  mobileDocumentScroll?: boolean;
  autoHideMobileHeader?: boolean;
};

type AppShellUser = {
  email: string;
  image: string | null;
  name: string;
  role: "Admin" | "User";
  canManageAdmins: boolean;
};

function MusicLogoIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="currentColor"
      className="size-6"
    >
      <path d="M17 3.8a1 1 0 0 0-1.2-.98l-8 1.6A1 1 0 0 0 7 5.4v9.26A3.48 3.48 0 0 0 5.5 14.3C3.56 14.3 2 15.57 2 17.15S3.56 20 5.5 20 9 18.73 9 17.15V9.02l6-1.2v5.24a3.48 3.48 0 0 0-1.5-.34c-1.94 0-3.5 1.27-3.5 2.85s1.56 2.85 3.5 2.85 3.5-1.27 3.5-2.85V3.8Z" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className="size-5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m16 16 4 4" />
    </svg>
  );
}

function AnnotationIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className="size-4"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 19h14" />
      <path d="m7 15 8.5-8.5 2 2L9 17H7v-2Z" />
      <path d="M14 6l2 2" />
    </svg>
  );
}

export async function AppShell({
  children,
  documentScroll = false,
  focusMode = false,
  mobileDocumentScroll = true,
  autoHideMobileHeader = true,
}: AppShellProps) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  const userRecord = session?.user?.id
    ? await prisma.betterAuthUser.findUnique({
        where: { id: session.user.id },
        select: { role: true },
      })
    : null;
  const notificationItems = session?.user?.id ? await listChartReviewBellItems(session.user.id) : [];
  const canManageAdmins = session?.user?.id ? await TrackService.isTrackSuperAdmin(session.user.id) : false;
  const user: AppShellUser | null =
    session?.user?.email && session.user.name
      ? {
          email: session.user.email,
          image: session.user.image ?? null,
          name: session.user.name,
          role: userRecord?.role === "ADMIN" ? "Admin" : "User",
          canManageAdmins,
        }
      : null;

  return (
    <OfflineAccountProvider userId={session?.user?.id ?? null}>
    <AppMenuProvider>
      <div
        data-scroll-mode={documentScroll ? "document" : mobileDocumentScroll ? "responsive" : "contained"}
        style={{ paddingBottom: "var(--music-player-height, 0px)" }}
        className={
          documentScroll
            ? "app-shell flex min-h-dvh flex-col bg-[#f4f4f4] text-[#111] dark:bg-black dark:text-[#f5f5f5]"
            : mobileDocumentScroll
            ? "app-shell flex min-h-dvh flex-col bg-[#f4f4f4] text-[#111] lg:h-dvh lg:overflow-hidden dark:bg-black dark:text-[#f5f5f5]"
            : "app-shell flex h-dvh flex-col overflow-hidden bg-[#f4f4f4] text-[#111] dark:bg-black dark:text-[#f5f5f5]"
        }
      >
        <ToastProvider />
        {session?.user?.id ? (
          <AndroidPushRegistration userId={session.user.id} sessionId={session.session.id} />
        ) : null}
        <MobileAutoHideHeader enabled={autoHideMobileHeader}>
          <div className="flex flex-col gap-2">
            <div className="flex min-h-14 min-w-0 items-center gap-2">
              <MobileMenuButton />
              <Link
                href="/track/new/annotate"
                className="inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-[#ed1746] px-3 text-[11px] font-bold text-white transition hover:bg-[#cf123b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] md:hidden dark:bg-[#ed1746] dark:text-white dark:hover:bg-[#ff315d]"
              >
                Create chart/tab
              </Link>
              <Link
                href="/"
                aria-label="ChordPH home"
                className="hidden size-11 shrink-0 items-center justify-center rounded-full bg-[#111] text-[#ed1746] transition hover:bg-[#2c2c2c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] md:flex dark:bg-[#111] dark:text-[#ed1746] dark:hover:bg-[#1f1f1f]"
              >
                <MusicLogoIcon />
              </Link>
              <form
                action="/browse"
                className="hidden min-w-0 flex-1 md:block md:max-w-[620px]"
              >
                <label className="flex h-11 min-w-0 items-center gap-3 rounded-full border border-[#dedede] bg-white px-4 text-[#696969] transition focus-within:border-[#b8b8b8] focus-within:bg-white focus-within:shadow-[0_0_0_3px_rgba(237,23,70,0.08)] dark:border-[#2a2a2a] dark:bg-[#1f1f1f] dark:text-[#b4b4bc] dark:focus-within:border-[#494949] dark:focus-within:bg-[#252525]">
                  <span className="sr-only">Search tracks</span>
                  <SearchIcon />
                  <input
                    type="search"
                    name="q"
                    maxLength={100}
                    placeholder="What do you want to play?"
                    className="h-full min-w-0 flex-1 bg-transparent text-[14px] font-medium text-[#171717] outline-none placeholder:text-[#777] dark:text-[#f5f5f5] dark:placeholder:text-[#a1a1aa]"
                  />
                </label>
              </form>
              <Link
                href="/track/new/annotate"
                className="hidden h-10 shrink-0 items-center gap-2 rounded-full bg-[#ed1746] px-4 text-[13px] font-bold text-white transition hover:bg-[#cf123b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] md:inline-flex dark:bg-[#ed1746] dark:text-white dark:hover:bg-[#ff315d]"
              >
                <AnnotationIcon />
                Create a chord chart/tab
              </Link>
              <nav
                aria-label="Account navigation"
                className="ml-auto flex min-w-0 items-center justify-end gap-2"
              >
                {!user ? (
                  <>
                    <Link
                      href="/signup"
                      className="inline-flex h-9 items-center rounded-full px-3 text-[13px] font-bold text-[#5f5f5f] transition hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] dark:text-[#b4b4bc] dark:hover:text-white"
                    >
                      Sign up
                    </Link>
                    <Link
                      href="/login"
                      className="inline-flex h-10 items-center rounded-full bg-[#111] px-5 text-[13px] font-bold text-white transition hover:bg-[#2c2c2c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] dark:bg-white dark:text-[#111] dark:hover:bg-[#e4e4e7]"
                    >
                      Log in
                    </Link>
                  </>
                ) : null}
                {user ? <NotificationButton items={notificationItems} /> : null}
                <ThemeToggle className="size-10" />
              </nav>
            </div>
          </div>
        </MobileAutoHideHeader>

        <div
          className={
            documentScroll
              ? focusMode
                ? "flex flex-1 p-2"
                : "grid flex-1 gap-2 p-2 lg:grid-cols-[minmax(220px,280px)_1fr]"
              : focusMode
              ? "flex min-h-0 flex-1 p-2"
              : mobileDocumentScroll
                ? "grid flex-1 gap-2 p-2 lg:min-h-0 lg:grid-cols-[minmax(220px,280px)_1fr]"
                : "grid min-h-0 flex-1 gap-2 p-2 lg:grid-cols-[minmax(220px,280px)_1fr]"
          }
        >
          <LeftLibraryPanel
            user={user}
            showDesktop={!focusMode}
          />
          <main
            className={
              documentScroll
                ? "flex min-w-0 flex-1"
                : mobileDocumentScroll
                ? "flex min-w-0 flex-1 lg:h-full lg:min-h-0"
                : "flex h-full min-h-0 min-w-0 flex-1"
            }
          >
            {children}
          </main>
        </div>

        {!focusMode ? <QuickToolsDock /> : null}
        {!focusMode ? <StickyMusicPlayer /> : null}
      </div>
    </AppMenuProvider>
    </OfflineAccountProvider>
  );
}
