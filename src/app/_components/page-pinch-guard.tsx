"use client";

import { useEffect } from "react";

let guardMounted = false;
let activeStages = 0;

function blockPinch(event: TouchEvent): void {
  if (event.touches.length > 1 && event.cancelable) event.preventDefault();
}

function syncTouchListeners(): void {
  for (const type of ["touchstart", "touchmove"] as const) {
    if (guardMounted && activeStages === 0) {
      document.addEventListener(type, blockPinch, { capture: true, passive: false });
    } else {
      document.removeEventListener(type, blockPinch, true);
    }
  }
}

export function useStageTouchScrolling(): void {
  useEffect(() => {
    if (!window.CSS?.supports("touch-action", "pan-y")) return;
    activeStages++;
    syncTouchListeners();
    return () => {
      activeStages--;
      syncTouchListeners();
    };
  }, []);
}

export function PagePinchGuard() {
  useEffect(() => {
    function blockGesture(event: Event): void {
      if (event.cancelable) event.preventDefault();
    }

    const controller = new AbortController();
    const options = { capture: true, passive: false, signal: controller.signal };
    guardMounted = true;
    syncTouchListeners();
    document.addEventListener("gesturestart", blockGesture, options);
    document.addEventListener("gesturechange", blockGesture, options);
    return () => {
      guardMounted = false;
      syncTouchListeners();
      controller.abort();
    };
  }, []);

  return null;
}
