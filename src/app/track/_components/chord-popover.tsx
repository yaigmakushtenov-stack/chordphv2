"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

type ChordPopoverProps = {
  content: ReactNode;
  children: ReactNode;
  constrainWidth?: boolean;
};

export function ChordPopover({
  content,
  children,
  constrainWidth = false,
}: ChordPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const anchor = rootRef.current;
    const panel = panelRef.current;
    if (!isOpen || !anchor || !panel) return;
    const popoverPanel = panel;
    const popoverAnchor = anchor;

    function positionPanel() {
      const trigger = popoverAnchor.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = document.documentElement.clientHeight;
      const position = getPanelPosition(trigger, popoverPanel.offsetWidth, popoverPanel.scrollHeight, viewportWidth, viewportHeight);
      popoverPanel.style.left = `${position.left}px`;
      popoverPanel.style.top = `${position.top}px`;
      popoverPanel.style.maxHeight = `${position.maxHeight}px`;
    }

    positionPanel();
    window.addEventListener("resize", positionPanel);
    return () => window.removeEventListener("resize", positionPanel);
  }, [isOpen, content]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function handlePointerDown(event: globalThis.PointerEvent) {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target) &&
        !panelRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    }

    function handleScroll(event: Event) {
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      setIsOpen(false);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("scroll", handleScroll, true);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("scroll", handleScroll, true);
    };
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  function handleBlur(event: FocusEvent<HTMLSpanElement>) {
    if (
      event.relatedTarget instanceof Node &&
      (rootRef.current?.contains(event.relatedTarget) || panelRef.current?.contains(event.relatedTarget))
    ) {
      return;
    }

    setIsOpen(false);
  }

  function openPopover() {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    setIsOpen(true);
  }

  function scheduleClose() {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setIsOpen(false);
      closeTimerRef.current = null;
    }, 300);
  }

  function handlePointerDown(event: PointerEvent<HTMLSpanElement>) {
    if ((event.target as HTMLElement).closest("[data-chord-popover-panel]")) {
      return;
    }

    setIsOpen((currentValue) => !currentValue);
  }

  return (
    <span
      ref={rootRef}
      className={constrainWidth ? "relative inline-flex max-w-full" : "relative inline-flex"}
      onBlur={handleBlur}
      onMouseEnter={openPopover}
      onMouseLeave={scheduleClose}
      onPointerDown={handlePointerDown}
      onClick={(event) => {
        if (event.detail === 0 && !panelRef.current?.contains(event.target as Node)) openPopover();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && isOpen) {
          if (panelRef.current?.contains(document.activeElement)) rootRef.current?.querySelector("button")?.focus();
          setIsOpen(false);
        }
      }}
    >
      {children}
      {isOpen ? createPortal(
        <div
          ref={panelRef}
          data-chord-popover-panel
          onMouseEnter={openPopover}
          onMouseLeave={scheduleClose}
          className="fixed z-[80] w-max max-w-[calc(100vw-1rem)] overflow-auto rounded-md font-mono shadow-[0_12px_35px_rgba(0,0,0,0.22)]"
        >
          {content}
        </div>,
        document.body,
      ) : null}
    </span>
  );
}

function getPanelPosition(
  trigger: Pick<DOMRect, "top" | "bottom" | "left" | "width">,
  panelWidth: number,
  panelHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): { left: number; top: number; maxHeight: number } {
  const margin = 8;
  const gap = 6;
  const above = trigger.top - gap - margin;
  const below = viewportHeight - trigger.bottom - gap - margin;
  const placeAbove = panelHeight <= above || above >= below;
  const maxHeight = Math.max(0, placeAbove ? above : below);
  const left = trigger.left + (trigger.width - panelWidth) / 2;

  return {
    left: Math.max(margin, Math.min(left, viewportWidth - panelWidth - margin)),
    top: placeAbove ? trigger.top - gap - Math.min(panelHeight, maxHeight) : trigger.bottom + gap,
    maxHeight,
  };
}
