"use client";

import { useEffect, useRef, type RefObject } from "react";

type ScrollTrace = { recordWrite: (kind: "auto" | "jump" | "remote") => void };

export function useStageScrollTrace(scrollerRef: RefObject<HTMLDivElement | null>): RefObject<ScrollTrace | null> {
  const trace = useRef<ScrollTrace | null>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("stageTrace") !== "1") return;
    const scroller = scrollerRef.current;
    if (!scroller) return;

    let frame = 0;
    let timeout = 0;
    let start = 0;
    let previousFrame = 0;
    let maxFrameGap = 0;
    let gapsOver50 = 0;
    let touches = 0;
    let scrollEvents = 0;
    let startTop = 0;
    let writes = { auto: 0, jump: 0, remote: 0 };
    const output = document.createElement("output");
    output.style.cssText = "position:fixed;left:8px;bottom:calc(74px + env(safe-area-inset-bottom));z-index:89;background:#151515;color:#fff;padding:6px;max-width:calc(100% - 16px);pointer-events:none;font:11px/1.45 monospace;white-space:pre-wrap";
    output.textContent = "Stage trace: swipe once, then pause.";
    document.body.append(output);

    function sample(now: number) {
      const gap = now - previousFrame;
      if (previousFrame) {
        maxFrameGap = Math.max(maxFrameGap, gap);
        if (gap > 50) gapsOver50++;
      }
      previousFrame = now;
      frame = requestAnimationFrame(sample);
    }
    function finish() {
      if (!start || !scroller) return;
      cancelAnimationFrame(frame);
      const elapsed = Math.round(performance.now() - start);
      output.textContent = `Stage trace · ${elapsed}ms · scrollTop ${Math.round(startTop)}→${Math.round(scroller.scrollTop)}px\nTouch moves ${touches} · scroll events ${scrollEvents} · max frame gap ${Math.round(maxFrameGap)}ms (${gapsOver50} >50ms)\nApp scroll writes: auto ${writes.auto} · jump ${writes.jump} · remote ${writes.remote}`;
      start = 0;
    }
    function scheduleFinish() {
      window.clearTimeout(timeout);
      timeout = window.setTimeout(finish, 800);
    }
    function begin(event: TouchEvent) {
      if (!scroller || event.touches.length !== 1) return;
      cancelAnimationFrame(frame);
      start = performance.now();
      previousFrame = 0;
      maxFrameGap = 0;
      gapsOver50 = 0;
      touches = 0;
      scrollEvents = 0;
      writes = { auto: 0, jump: 0, remote: 0 };
      startTop = scroller.scrollTop;
      frame = requestAnimationFrame(sample);
      scheduleFinish();
    }
    function touchMove() { if (start) { touches++; scheduleFinish(); } }
    function scroll() { if (start) { scrollEvents++; scheduleFinish(); } }

    const controller = new AbortController();
    const options = { passive: true, signal: controller.signal };
    scroller.addEventListener("touchstart", begin, options);
    scroller.addEventListener("touchmove", touchMove, options);
    scroller.addEventListener("scroll", scroll, options);
    trace.current = { recordWrite(kind) { if (start) writes[kind]++; } };

    return () => {
      controller.abort();
      window.clearTimeout(timeout);
      cancelAnimationFrame(frame);
      trace.current = null;
      output.remove();
    };
  }, [scrollerRef]);
  return trace;
}
