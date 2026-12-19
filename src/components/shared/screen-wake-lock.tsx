"use client";

import { useEffect, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";

type NativeScreenWakeLockPlugin = {
  acquire(options: { id: string }): Promise<void>;
  release(options: { id: string }): Promise<void>;
};

const NativeScreenWakeLock = registerPlugin<NativeScreenWakeLockPlugin>("ScreenWakeLock");

export function ScreenWakeLock() {
  const [isUnavailable, setIsUnavailable] = useState(false);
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

    function reportUnavailable(): void {
      if (!disposed && document.visibilityState === "visible") {
        setIsUnavailable(true);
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
            setIsUnavailable(false);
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
      if (!window.isSecureContext || !("wakeLock" in navigator)) {
        reportUnavailable();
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
          reportUnavailable();
          return;
        }
        lock = sentinel;
        setIsUnavailable(false);
        setDismissed(false);
        sentinel.addEventListener("release", () => {
          if (lock !== sentinel) return;
          lock = null;
          if (document.visibilityState !== "visible" || disposed) return;
          if (!retryAllowed) {
            reportUnavailable();
            return;
          }
          retryAllowed = false;
          retryTimer = window.setTimeout(() => void acquireLock(), 1000);
        }, { once: true });
      } catch {
        if (retryAllowed && !disposed) {
          retryAllowed = false;
          retryOnInteraction = true;
        }
        reportUnavailable();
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

    void acquireLock();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    document.addEventListener("pointerdown", handleInteraction, true);
    window.addEventListener("pageshow", resume);
    window.addEventListener("focus", resume);
    return () => {
      disposed = true;
      window.clearTimeout(retryTimer);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      document.removeEventListener("pointerdown", handleInteraction, true);
      if (nativeId && nativeActive) releaseNative(nativeId);
      if (lock) {
        const sentinel = lock;
        lock = null;
        void releaseLock(sentinel);
      }
    };
  }, []);

  return isUnavailable && !dismissed ? (
    <p role="status" className="fixed left-3 top-3 z-50 flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-full border border-[#dedede] bg-white px-3 py-2 text-[11px] text-[#555] shadow-sm dark:border-[#3a3a3f] dark:bg-[#202023] dark:text-[#d4d4d8]">
      Keep-awake unavailable. Your screen may sleep.
      <button type="button" onClick={() => setDismissed(true)} className="rounded-full px-2 py-1 font-semibold hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-[#ed1746] dark:hover:bg-zinc-700 dark:focus-visible:outline-[#ff7090]">Dismiss</button>
    </p>
  ) : null;
}
