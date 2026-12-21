"use client";

import { useSyncExternalStore } from "react";

export const CHART_FONTS = [
  { name: "Classic", family: '"Courier New", Courier, monospace' },
  { name: "Modern", family: 'system-ui, "Segoe UI", sans-serif' },
  { name: "Rounded", family: 'ui-rounded, "Arial Rounded MT Bold", "Trebuchet MS", sans-serif-medium, sans-serif' },
  { name: "Serif", family: 'Georgia, "Times New Roman", serif' },
  { name: "Mono", family: 'ui-monospace, Menlo, Consolas, monospace' },
] as const;

type ChartFont = (typeof CHART_FONTS)[number];
const key = "chordph:chart-font";
const changeEvent = "chordph:chart-font-change";
let sessionFont: ChartFont | undefined;

function subscribe(listener: () => void): () => void {
  function onStorage(event: StorageEvent): void {
    if (event.key !== key && event.key !== null) return;
    sessionFont = undefined;
    listener();
  }
  window.addEventListener("storage", onStorage);
  window.addEventListener(changeEvent, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(changeEvent, listener);
  };
}

function readFont(): ChartFont {
  if (sessionFont) return sessionFont;
  try {
    const saved = window.localStorage.getItem(key);
    return CHART_FONTS.find((font) => font.name === saved) ?? CHART_FONTS[0];
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    return CHART_FONTS[0];
  }
}

export function useChartFont(): ChartFont {
  return useSyncExternalStore(subscribe, readFont, () => CHART_FONTS[0]);
}

export function setChartFont(name: string): void {
  const font = CHART_FONTS.find((option) => option.name === name);
  if (!font) return;
  try {
    window.localStorage.setItem(key, font.name);
    sessionFont = undefined;
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    sessionFont = font;
  }
  window.dispatchEvent(new Event(changeEvent));
}
