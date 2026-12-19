"use client";

import { useEffect, useRef, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";

type NativeScreenWakeLockPlugin = {
  acquire(options: { id: string }): Promise<void>;
  release(options: { id: string }): Promise<void>;
};

const NativeScreenWakeLock = registerPlugin<NativeScreenWakeLockPlugin>("ScreenWakeLock");

const wakeMessages = {
  insecure: "Open ChordPH over HTTPS to keep the screen awake.",
  unsupported: "This browser can’t keep the screen awake. Try an updated browser.",
  denied: "The device or browser denied keep-awake. Your screen may sleep.",
  released: "The device stopped keeping the screen awake.",
  failed: "Keep-awake failed. Your screen may sleep.",
};

export function ScreenWakeLock() {
  const [issue, setIssue] = useState<keyof typeof wakeMessages | null>(null);
  const retry = useRef<(() => void) | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let disposed = false;
    let pending = false;
    let lock: WakeLockSentinel | null = null;
    let retryTimer: number | undefined;
    let retryAllowed = true;
    let retryOnInteraction = false;
    let nativeActive = false;
    const nativeId = Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("ScreenWakeLock")
      ? crypto.randomUUID()
      : null;

    function reportUnavailable(reason: keyof typeof wakeMessages): void {
      if (!disposed && document.visibilityState === "visible") {
        setIssue(reason);
      }
    }

    function releaseNative(id: string): void {
      void NativeScreenWakeLock.release({ id }).catch((error: unknown) => {
        console.warn("Native screen wake lock release failed", {
          name: error instanceof Error ? error.name : "UnknownError",
        });
      });
    }

    async function releaseLock(sentinel: WakeLockSentinel): Promise<void> {
      try {
        await sentinel.release();
      } catch (error: unknown) {
        console.warn("Screen wake lock release failed", {
          name: error instanceof Error ? error.name : "UnknownError",
        });
      }
    }

    async function acquireLock(): Promise<void> {
      if (disposed || pending || nativeActive || lock || document.visibilityState !== "visible") {
        return;
      }
      if (nativeId) {
        pending = true;
        try {
          await NativeScreenWakeLock.acquire({ id: nativeId });
          if (disposed) releaseNative(nativeId);
          else {
            nativeActive = true;
            setIssue(null);
            setDismissed(false);
          }
          return;
        } catch (error: unknown) {
          if (disposed || document.visibilityState !== "visible") return;
          console.warn("Trying browser wake lock after Android request failed", {
            name: error instanceof Error ? error.name : "UnknownError",
          });
        } finally {
          pending = false;
        }
      }
      if (!window.isSecureContext || !navigator.wakeLock?.request) {
        reportUnavailable(window.isSecureContext ? "unsupported" : "insecure");
        return;
      }

      pending = true;
      try {
        const sentinel = await navigator.wakeLock.request("screen");
        if (disposed || document.visibilityState !== "visible") {
          void releaseLock(sentinel);
          return;
        }

        if (sentinel.released) {
          reportUnavailable("released");
          return;
        }
        lock = sentinel;
        setIssue(null);
        setDismissed(false);
        sentinel.addEventListener("release", () => {
          if (lock !== sentinel) return;
          lock = null;
          if (document.visibilityState !== "visible" || disposed) return;
          if (!retryAllowed) {
            reportUnavailable("released");
            return;
          }
          retryAllowed = false;
          retryTimer = window.setTimeout(() => void acquireLock(), 1000);
        }, { once: true });
      } catch (error: unknown) {
        if (retryAllowed && !disposed) {
          retryAllowed = false;
          retryOnInteraction = true;
        }
        reportUnavailable(error instanceof DOMException && error.name === "NotAllowedError" ? "denied" : "failed");
      } finally {
        pending = false;
      }
    }

    function handleInteraction(): void {
      if (!retryOnInteraction) return;
      retryOnInteraction = false;
      void acquireLock();
    }

    function resume(): void {
      window.clearTimeout(retryTimer);
      retryAllowed = true;
      retryOnInteraction = false;
      void acquireLock();
    }

    function handleVisibilityChange(): void {
      if (document.visibilityState === "visible") {
        resume();
      } else if (lock) {
        const sentinel = lock;
        lock = null;
        void releaseLock(sentinel);
      }
    }

    retry.current = resume;
    void acquireLock();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    document.addEventListener("click", handleInteraction, true);
    window.addEventListener("pageshow", resume);
    window.addEventListener("focus", resume);
    return () => {
      disposed = true;
      retry.current = null;
      window.clearTimeout(retryTimer);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      document.removeEventListener("click", handleInteraction, true);
      if (nativeId && nativeActive) releaseNative(nativeId);
      if (lock) {
        const sentinel = lock;
        lock = null;
        void releaseLock(sentinel);
      }
    };
  }, []);

  return issue && !dismissed ? (
    <p role="status" className="fixed left-3 top-[calc(env(safe-area-inset-top)+4.5rem)] z-50 flex w-fit max-w-[min(26rem,calc(100vw-1.5rem))] flex-wrap items-center gap-2 rounded-xl border border-[#dedede] bg-white px-3 py-2 text-xs text-[#555] shadow-sm dark:border-[#3a3a3f] dark:bg-[#202023] dark:text-[#d4d4d8]">
      <span className="min-w-36 flex-1">{wakeMessages[issue]}</span>
      {issue !== "unsupported" && issue !== "insecure" ? (
        <button type="button" onClick={() => retry.current?.()} className="rounded-full bg-[#ed1746] px-3 py-2 font-semibold text-white hover:bg-[#c90f39] focus-visible:outline-2 focus-visible:outline-[#ed1746] dark:bg-[#c90f39] dark:hover:bg-[#ae1036] dark:focus-visible:outline-[#ff7090]">Retry</button>
      ) : null}
      <button type="button" onClick={() => setDismissed(true)} className="rounded-full px-2 py-1 font-semibold hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-[#ed1746] dark:hover:bg-zinc-700 dark:focus-visible:outline-[#ff7090]">Dismiss</button>
    </p>
  ) : null;
}
