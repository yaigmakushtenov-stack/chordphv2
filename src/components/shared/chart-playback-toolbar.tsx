"use client";

import { PlainXIcon, plainXControlClass } from "@/components/shared/plain-x-control";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { CHART_FONTS, setChartFont, useChartFont } from "@/components/shared/chords/chart-font";
import { AutoScrollSpeedControls } from "@/components/shared/auto-scroll-speed-controls";
import { getChordRootPitch, transposeChord, type AccidentalPreference } from "@/lib/chords/chord-pro";
import { MUSICAL_KEYS } from "@/lib/music/track-options";
import styles from "./chart-playback-toolbar.module.css";

export const YouTubePinContext = createContext<{
  available: boolean;
  pinned: boolean;
  register: (element: HTMLDivElement | null) => void;
  setPinned: (value: boolean) => void;
} | null>(null);

export function YouTubePinProvider({ children }: { children: ReactNode }) {
  const [available, setAvailable] = useState(false);
  const [pinned, setPinned] = useState(false);
  const register = useCallback((element: HTMLDivElement | null) => {
    setAvailable(Boolean(element));
    if (!element) setPinned(false);
  }, []);
  return (
    <YouTubePinContext value={{ available, pinned, register, setPinned }}>
      {children}
    </YouTubePinContext>
  );
}

export function ChartPlaybackDock({ areaRef, dockRef, children }: { areaRef: RefObject<HTMLElement | null>; dockRef?: RefObject<HTMLDivElement | null>; children: ReactNode }) {
  const [bounds, setBounds] = useState<{ left: number; width: number } | null>(null);

  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    function updateBounds(): void {
      if (!area) return;
      const rect = area.getBoundingClientRect();
      const left = Math.max(0, rect.left + area.clientLeft);
      const right = Math.min(document.documentElement.clientWidth, rect.left + area.clientLeft + area.clientWidth);
      const next = { left, width: Math.max(0, right - left) };
      setBounds((current) => current?.left === next.left && current.width === next.width ? current : next);
    }
    updateBounds();
    const observer = new ResizeObserver(updateBounds);
    observer.observe(area);
    window.addEventListener("resize", updateBounds);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateBounds);
    };
  }, [areaRef]);

  return <div ref={dockRef} data-chart-playback-dock className="@container/playback pointer-events-none fixed bottom-0 z-40 flex justify-center" style={bounds ? { left: bounds.left, width: bounds.width } : { visibility: "hidden" }}>{children}</div>;
}

export type ChartSongNavigation = { previous: ReactNode; next: ReactNode };

type ChartPlaybackToolbarProps = {
  isDark: boolean;
  speed: number;
  zoom: number;
  minZoom: number;
  maxZoom: number;
  accidentals: AccidentalPreference;
  onPlay: () => void;
  onSpeedDown: () => void;
  onSpeedUp: () => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onAccidentalsChange: () => void;
  displayKey: string;
  transposeControls: ReactNode;
  keyOptions?: ReactNode | ((close: () => void) => ReactNode);
  viewControls: ReactNode;
  diagramControls?: ReactNode;
  songNavigation?: ChartSongNavigation;
  options?: ReactNode | ((close: () => void) => ReactNode);
  className?: string;
};

export function ChartPlaybackToolbar({ isDark, speed, zoom, minZoom, maxZoom, accidentals, onPlay, onSpeedDown, onSpeedUp, onZoomOut, onZoomIn, onAccidentalsChange, displayKey, transposeControls, keyOptions, viewControls, diagramControls, songNavigation, options, className = "" }: ChartPlaybackToolbarProps) {
  const youtube = useContext(YouTubePinContext);
  const [panel, setPanel] = useState<"key" | "scroll" | "display" | null>(null);
  const [focusRequest, requestFocus] = useState(0);
  const panelId = useId();
  const chartFont = useChartFont();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const surface = isDark ? "border-[#343740] bg-[#17191f] text-[#f5f3ed]" : "border-[#d8d3c8] bg-white text-[#151515]";
  const control = "flex h-11 min-w-0 items-center justify-center gap-1 px-1 text-xs font-bold";
  const panelButton = control;
  const panelTitle = panel === "key" ? "Song key" : panel === "scroll" ? "Auto scroll" : "Chart display";

  function closePanel(): void {
    setPanel(null);
    requestFocus((request) => request + 1);
  }

  useEffect(() => {
    if (focusRequest > 0) triggerRef.current?.focus({ preventScroll: true });
  }, [focusRequest]);

  useEffect(() => {
    if (!panel) return;
    panelRef.current?.focus({ preventScroll: true });
    function closeOnOutside(event: PointerEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) setPanel(null);
    }
    function closeOnEscape(event: KeyboardEvent): void {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setPanel(null);
      triggerRef.current?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [panel]);

  function trigger(kind: NonNullable<typeof panel>, label: string, column: string, children: ReactNode) {
    return <button type="button" aria-label={label} title={kind === "scroll" ? label : undefined} aria-controls={panel === kind ? panelId : undefined} aria-expanded={panel === kind} className={`row-start-1 ${column} ${control} ${styles.button} ${kind === "scroll" ? styles.primary : ""}`} onClick={(event) => {
      triggerRef.current = event.currentTarget;
      setPanel((active) => active === kind ? null : kind);
    }}>{children}</button>;
  }

  return <div ref={rootRef} data-theme={isDark ? "dark" : "light"} className={`${styles.toolbar} ${styles.phoneInset} relative min-w-0 border-t px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-3 ${isDark ? "border-[#23252a] bg-[#111216] text-[#f5f3ed]" : "border-[#dedbd2] bg-[#fffdf8] text-[#151515]"} ${className}`}>
    {panel ? <div id={panelId} ref={panelRef} tabIndex={-1} role="region" aria-label={panelTitle} className={`${styles.panel} slide-up-panel absolute bottom-full left-2 right-2 z-50 mb-2 grid max-h-[max(3rem,min(28rem,calc(100dvh-5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))))] gap-3 overflow-y-auto rounded-2xl border p-3 shadow-2xl outline-none sm:left-1/2 sm:right-auto sm:w-[min(24rem,calc(100cqw-1rem))] sm:-translate-x-1/2 ${surface}`}>
      <div className="flex items-center justify-between gap-2"><span className="font-bold">{panelTitle}</span><button type="button" aria-label={`Close ${panelTitle.toLowerCase()}`} onClick={closePanel} className={`${plainXControlClass} ${styles.panelClose}`}><PlainXIcon /></button></div>
      {panel === "key" ? <>
        <div className="flex flex-wrap items-center gap-2">
          {transposeControls}
          <button type="button" aria-label={accidentals === "sharps" ? "Use flat chord names" : "Use sharp chord names"} onClick={onAccidentalsChange} className={`${panelButton} px-3`}>{accidentals === "sharps" ? "♯ Sharps" : "♭ Flats"}</button>
        </div>
        <p className="text-xs opacity-70">Tap the key to choose a key or reset transposition.</p>
        {typeof keyOptions === "function" ? keyOptions(closePanel) : keyOptions}
      </> : panel === "scroll" ? <>
      <div className={styles.scrollControls}>
        <button type="button" aria-label={speed > 0 ? "Pause auto-scroll" : "Start auto-scroll"} title={speed > 0 ? "Pause auto-scroll" : "Start auto-scroll"} onClick={onPlay} className={`${panelButton} ${styles.primary} ${styles.scrollToggle}`}><ScrollPlaybackIcon playing={speed > 0} /></button>
        <AutoScrollSpeedControls compact speed={speed} isDark={isDark} onDecrease={onSpeedDown} onIncrease={onSpeedUp} />
      </div>
      {youtube?.available && (
        <button type="button" className={panelButton} onClick={() => {
          youtube.setPinned(!youtube.pinned);
          closePanel();
        }}>
          {youtube.pinned ? "Return YouTube to links" : "Pin YouTube at top"}
        </button>
      )}
      </> : <>
        <div role="group" aria-label="Chart font size controls" className={`${styles.group} w-fit`}>
          <button type="button" aria-label="Decrease chart font size" disabled={zoom <= minZoom} onClick={onZoomOut} className={`${control} w-11 disabled:opacity-40`}><ZoomIcon /></button>
          <span className="min-w-14 text-center text-xs font-bold tabular-nums">{Math.round(zoom * 100)}%</span>
          <button type="button" aria-label="Increase chart font size" disabled={zoom >= maxZoom} onClick={onZoomIn} className={`${control} w-11 disabled:opacity-40`}><ZoomIcon plus /></button>
        </div>
        <label className="flex items-center justify-between gap-3 text-sm font-bold">
          Chart font
          <select
            value={chartFont.name}
            onChange={(event) => setChartFont(event.target.value)}
            style={{ fontFamily: chartFont.family }}
            className={`h-11 min-w-0 flex-1 rounded-full border px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] ${surface}`}
          >
            {CHART_FONTS.map((font) => (
              <option key={font.name} value={font.name} style={{ fontFamily: font.family }}>{font.name}</option>
            ))}
          </select>
        </label>
        <div className="grid gap-2 sm:grid-cols-2">{viewControls}{diagramControls}</div>
        {typeof options === "function" ? options(closePanel) : options}
      </>}
    </div> : null}
    <div role="group" aria-label="Chart playback toolbar" className={`mx-auto grid w-full max-w-lg items-center gap-1 ${songNavigation ? "grid-cols-5" : "grid-cols-3"}`}>
      {songNavigation ? <div className={`${styles.slot} col-start-1 row-start-1 text-xs`}>{songNavigation.previous}</div> : null}
      {trigger("key", `Change song key${displayKey ? `, current key ${displayKey}` : ""}`, songNavigation ? "col-start-2" : "col-start-1", <>Key <span className="truncate text-[#b31235] dark:text-[#ff7492]">{displayKey || "·"}</span></>)}
      {trigger("scroll", speed > 0 ? `Auto-scroll speed ${speed}, settings` : "Auto-scroll settings", songNavigation ? "col-start-3" : "col-start-2", <ScrollPlaybackIcon playing={speed > 0} />)}
      {trigger("display", "Chart size and display", songNavigation ? "col-start-4" : "col-start-3", <span className="text-base">Aa</span>)}
      {songNavigation ? <div className={`${styles.slot} col-start-5 row-start-1 text-xs`}>{songNavigation.next}</div> : null}
    </div>
  </div>;
}
export function ChartTransposeControls({ value, displayKey, originalKey, onChange, disabled = false }: { value: number; displayKey: string; originalKey?: string; onChange: (value: number, key?: string) => void; disabled?: boolean; isDark: boolean }) {
  const sharpKeys = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const flatKeys = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
  const normalizedKey = transposeChord(displayKey, 0, "sharps");
  const keyMatch = normalizedKey?.match(/^([A-G][#b]?)(.*)$/);
  const currentPitch = getChordRootPitch(displayKey);
  const keySuffix = keyMatch?.[2] ?? "";
  const keyNames = originalKey ? MUSICAL_KEYS : displayKey.includes("b") ? flatKeys : sharpKeys;
  const options = keyNames.map((key) => key + keySuffix);
  const resetKey = originalKey || transposeChord(displayKey, -value, displayKey.includes("b") ? "flats" : "sharps");
  const buttonClass = "flex h-full w-9 shrink-0 items-center justify-center font-bold transition hover:bg-[#ed1746] hover:text-white focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#ed1746] disabled:opacity-40";
  return <div className="flex min-w-0 items-center gap-1 whitespace-nowrap text-[11px] font-bold @min-[640px]/playback:*:h-11">
    <div role="group" aria-label="Transpose controls" className={`${styles.group} shrink-0`}>
      <button type="button" disabled={disabled || value <= -12} aria-label="Transpose down one semitone" onClick={() => onChange(value - 1)} className={buttonClass}>−</button>
      <div data-key-field className={`relative grid w-12 shrink-0 place-items-center self-stretch has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-inset has-[:focus-visible]:outline-[#ed1746] text-current`}>
        <span aria-hidden="true" className="pointer-events-none">{displayKey || "Key"}</span>
        <select data-key-picker aria-label="Choose key or reset transposition" disabled={disabled || currentPitch === null} value={displayKey} onChange={(event) => {
          if (event.target.value === "reset") { onChange(0); return; }
          const targetKey = event.target.value;
          const targetPitch = getChordRootPitch(targetKey);
          if (targetPitch === null || currentPitch === null) return;
          const basePitch = ((currentPitch - value) % 12 + 12) % 12;
          const offset = (targetPitch - basePitch + 12) % 12;
          onChange(targetPitch === currentPitch ? value : offset > 6 ? offset - 12 : offset, targetKey);
        }} className="absolute inset-0 size-full cursor-pointer text-base opacity-0 disabled:cursor-default">
          {!options.includes(displayKey) ? <option value={displayKey}>{displayKey || "Key"}</option> : null}
          {options.map((key) => <option key={key} value={key}>{key}</option>)}
          <option value="reset">Reset to {resetKey || "original key"}</option>
        </select>
      </div>
      <button type="button" disabled={disabled || value >= 12} aria-label="Transpose up one semitone" onClick={() => onChange(value + 1)} className={buttonClass}>+</button>
    </div>
  </div>;
}

export function ChartViewSelect({ vocals, onChange, isDark }: { vocals: boolean; onChange: (vocals: boolean) => void; isDark: boolean }) {
  return <select aria-label="Chart view" value={vocals ? "vocals" : "instruments"} onChange={(event) => onChange(event.target.value === "vocals")} className={`h-11 rounded-full border px-3 text-[12px] font-bold focus-visible:outline-2 focus-visible:outline-[#ed1746] ${isDark ? "border-[#343740] bg-[#202023] text-white" : "border-[#d8d3c8] bg-white text-[#151515]"}`}><option value="instruments">Instruments</option><option value="vocals">Vocals</option></select>;
}

export function ChartDiagramSelect({ value, onChange, isDark }: { value: "guitar" | "piano" | "ukulele"; onChange: (value: "guitar" | "piano" | "ukulele") => void; isDark?: boolean }) {
  return <select aria-label="Chord diagram instrument" value={value} onChange={(event) => {
    const next = event.target.value;
    if (next === "guitar" || next === "piano" || next === "ukulele") onChange(next);
  }} className={`h-11 rounded-full border px-3 text-[12px] font-bold focus-visible:outline-2 focus-visible:outline-[#ed1746] ${isDark === true ? "border-[#343740] bg-[#202023] text-white" : isDark === false ? "border-[#d8d3c8] bg-white text-[#151515]" : "border-[#d8d3c8] bg-white text-[#151515] dark:border-[#343740] dark:bg-[#202023] dark:text-white"}`}><option value="guitar">Guitar diagrams</option><option value="piano">Piano diagrams</option><option value="ukulele">Ukulele diagrams</option></select>;
}

function ScrollPlaybackIcon({ playing }: { playing: boolean }) {
  return <svg aria-hidden="true" className="size-4 shrink-0" viewBox="0 0 24 24" fill="currentColor">
    {playing ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M8 5v14l11-7z" />}
  </svg>;
}

function ZoomIcon({ plus = false }: { plus?: boolean }) {
  return <svg aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5M7.5 10.5h6" />{plus ? <path d="M10.5 7.5v6" /> : null}</svg>;
}
