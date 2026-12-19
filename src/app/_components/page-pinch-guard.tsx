"use client";

import { useEffect } from "react";

export function PagePinchGuard() {
  useEffect(() => {
    function blockPinch(event: TouchEvent): void {
      if (event.touches.length > 1 && event.cancelable) event.preventDefault();
    }

    function blockGesture(event: Event): void {
      if (event.cancelable) event.preventDefault();
    }

    const controller = new AbortController();
    const options = { capture: true, passive: false, signal: controller.signal };
    document.addEventListener("touchstart", blockPinch, options);
    document.addEventListener("touchmove", blockPinch, options);
    document.addEventListener("gesturestart", blockGesture, options);
    document.addEventListener("gesturechange", blockGesture, options);
    return () => controller.abort();
  }, []);

  return null;
}
