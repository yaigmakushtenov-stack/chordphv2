"use client";

import { Fragment, useMemo, type CSSProperties, type ReactNode } from "react";

import { useChartFont } from "./chart-font";
import { getChordRowTokens, transposeChord } from "@/lib/chords/chord-pro";
import { getSectionTitle } from "@/lib/chords/song-sections";

export type SongChartLine = { id: string; text: string; sourceText?: string };
export type SongChartSection = {
  id: string;
  number: number;
  title: string;
  lines: SongChartLine[];
  showTitle?: boolean;
};

type ChordAnchor = { column: number; sourceLength: number; value: string; isSeparator?: true };
type ChartRow =
  | { kind: "paired"; id: string; lineIds: string[]; lyricLineId: string; lyrics: string; chords: ChordAnchor[] }
  | { kind: "standalone"; id: string; lineIds: string[]; text: string };

type SongChartProps = {
  sections: SongChartSection[];
  activeSectionIds?: readonly string[];
  className?: string;
  fontSize?: CSSProperties["fontSize"];
  lyricsOnly?: boolean;
  onLineElement?: (lineIds: string[], element: HTMLElement | null) => void;
  onSectionElement?: (sectionId: string, element: HTMLElement | null) => void;
  renderChord: (value: string) => ReactNode;
  renderWord?: (value: string, lineId: string, wordIndex: number) => ReactNode;
  renderSectionControls?: (section: SongChartSection) => ReactNode;
  sectionPlaceholderId?: string;
  theme?: "auto" | "dark" | "light";
};

export function SongChart({
  sections,
  activeSectionIds = [],
  className = "",
  fontSize,
  lyricsOnly = false,
  onLineElement,
  onSectionElement,
  renderChord,
  renderWord = (value) => value,
  renderSectionControls,
  sectionPlaceholderId,
  theme = "auto",
}: SongChartProps) {
  const chartFont = useChartFont();
  const chartSections = useMemo(
    () => sections.map((section) => ({ ...section, rows: getChartRows(section.lines).flatMap((row): ChartRow[] => {
      if (!lyricsOnly) return [row];
      if (row.kind === "standalone" && getChordAnchors(row.text).length) return [];
      const text = getLyricsText(row.kind === "paired" ? row.lyrics : row.text);
      if (getChordAnchors(text).length || /^\s*N\.?C\.?\s*$/i.test(text)) return [];
      return row.kind === "paired"
        ? [{ kind: "standalone", id: row.id, lineIds: row.lineIds, text: text.trimEnd() }]
        : [{ ...row, text }];
    }) })),
    [sections, lyricsOnly],
  );
  const surfaceClass = theme === "dark"
    ? "bg-[#202023] text-[#f5f5f5]"
    : theme === "light"
      ? "bg-[#fafafa] text-[#111]"
      : "bg-[#fafafa] text-[#111] dark:bg-[#202023] dark:text-[#f5f5f5]";
  const titleClass = theme === "dark"
    ? "bg-[#343438] text-[#d4d4d8]"
    : theme === "light"
      ? "bg-[#e9e9eb] text-[#4f4f55]"
      : "bg-[#e9e9eb] text-[#4f4f55] dark:bg-[#343438] dark:text-[#d4d4d8]";
  const borderClass = theme === "dark"
    ? "border-[#343438]"
    : theme === "light"
      ? "border-[#dedede]"
      : "border-[#dedede] dark:border-[#343438]";

  return (
    <div className={`min-w-0 space-y-5 leading-[1.5] ${className}`} style={{ fontSize, fontFamily: chartFont.family }}>
      {chartSections.map((section) => {
        const active = activeSectionIds.includes(section.id);

        return (
          <section
            key={section.id}
            ref={(element) => onSectionElement?.(section.id, element)}
            className={`relative min-w-0 scroll-mt-20 border-l-4 pl-3 ${active ? "border-[#ed1746]" : borderClass}`}
            aria-current={active ? "true" : undefined}
          >
            {sectionPlaceholderId === section.id ? (
              <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center rounded-xl border-2 border-dashed border-[#ed1746] bg-[#fff0f3] text-[12px] font-bold text-[#c90f39] dark:bg-[#3a111d] dark:text-[#fb7185]">
                Drop section here
              </div>
            ) : null}
            <div className={sectionPlaceholderId === section.id ? "invisible" : undefined}>
              {section.showTitle !== false || renderSectionControls ? (
                <div className="mb-2 flex min-w-0 items-center gap-2">
                  {section.showTitle !== false ? <span className={`inline-flex max-w-full flex-wrap items-center gap-2 rounded-full px-3 py-1 text-[0.85em] font-black uppercase tracking-[0.08em] ${active ? "bg-[#ed1746] text-white" : titleClass}`}>
                    <span>{section.number}</span>
                    <span className="min-w-0 break-words">{section.title}</span>
                  </span> : null}
                  {renderSectionControls ? <div className="ml-auto shrink-0">{renderSectionControls(section)}</div> : null}
                </div>
              ) : null}
              {!lyricsOnly || section.rows.some((row) => row.kind === "paired" || row.text.trim()) ? <div className={`min-w-0 rounded-xl px-3 py-3 ${surfaceClass}`}>
                {section.rows.map((row) => (
                  <div
                    key={row.id}
                    ref={(element) => onLineElement?.(row.lineIds, element)}
                    className="min-h-[1.5em] min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]"
                  >
                    {row.kind === "paired" ? (
                      <PairedRow
                        row={row}
                        proportional={chartFont.name !== "Classic" && chartFont.name !== "Mono"}
                        renderChord={renderChord}
                        renderWord={renderWord}
                      />
                    ) : (
                      <StandaloneRow row={row} renderChord={renderChord} renderWord={renderWord} />
                    )}
                  </div>
                ))}
              </div> : null}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function parseSongChartSource(source: string, originalSource = source): SongChartSection[] {
  const originalLines = originalSource.split("\n");
  const sections: SongChartSection[] = [];

  for (const [index, rawLine] of source.split("\n").entries()) {
    const title = getSectionTitle(rawLine);

    if (title) {
      sections.push({ id: `section-${sections.length}`, number: sections.length + 1, title, lines: [] });
      continue;
    }

    if (!sections.length) {
      sections.push({ id: "section-0", number: 1, title: "Song", showTitle: false, lines: [] });
    }

    sections[sections.length - 1].lines.push({ id: `line-${index}`, text: rawLine, sourceText: originalLines[index] });
  }

  return sections.filter((section) => section.lines.some((line) => line.text.trim()));
}

function getLyricsText(line: string): string {
  const text = line.replace(/\[([^\]\r\n]+)\]|\(([^)\r\n]+)\)/g, (match, bracketed: string | undefined, parenthesized: string | undefined) => transposeChord((bracketed ?? parenthesized ?? "").trim(), 0, "sharps") ? "" : match);
  const words = [...text.matchAll(/\S+/g)];
  let chordCount = 0;
  while (chordCount < words.length && transposeChord(words[chordCount][0], 0, "sharps")) chordCount += 1;
  if (chordCount >= 2 && chordCount < words.length) return text.slice(words[chordCount].index);
  return text;
}

function PairedRow({
  row,
  proportional,
  renderChord,
  renderWord,
}: {
  row: Extract<ChartRow, { kind: "paired" }>;
  proportional: boolean;
  renderChord: SongChartProps["renderChord"];
  renderWord: NonNullable<SongChartProps["renderWord"]>;
}) {
  const lyricCharacters = Array.from(row.lyrics);
  const lastChordColumn = Math.max(0, ...row.chords.map((chord) => chord.column + chord.sourceLength));
  const paddedLyrics = lyricCharacters
    .concat(Array(Math.max(0, lastChordColumn - lyricCharacters.length)).fill(" "))
    .join("");
  const tokens = paddedLyrics.match(/\S+|\s+/gu) ?? [];
  let column = 0;
  let wordIndex = 0;
  const parts: ReactNode[] = [];

  for (const [tokenIndex, token] of tokens.entries()) {
    const tokenStart = column;
    const tokenLength = Array.from(token).length;
    column += tokenLength;

    if (!token.trim()) {
      for (const [characterIndex, character] of Array.from(token).entries()) {
        const characterColumn = tokenStart + characterIndex;
        const chord = row.chords.find((item) => item.column === characterColumn);
        if (proportional && chord) {
          parts.push(
            <SpacedChordGroup
              key={`${tokenIndex}-${characterIndex}`}
              chords={row.chords.filter((item) => item.column === characterColumn)}
              start={characterColumn}
              lyrics={lyricCharacters}
              renderChord={renderChord}
            >
              {"\u00a0"}
            </SpacedChordGroup>,
          );
          continue;
        }
        parts.push(chord ? (
          <div
            key={`${tokenIndex}-${characterIndex}`}
            className="relative inline-block whitespace-pre pt-[1.5em] align-baseline"
          >
            <ChordAtColumn anchor={chord} renderChord={renderChord} />
            {"\u00a0"}
          </div>
        ) : <span key={`${tokenIndex}-${characterIndex}`}>{character}</span>);
      }
      continue;
    }

    const wordChords = row.chords.filter(
      (item) => item.column >= tokenStart && item.column < tokenStart + tokenLength,
    );
    if (proportional && wordChords.length) {
      parts.push(
        <SpacedChordGroup
          key={tokenIndex}
          chords={wordChords}
          start={tokenStart}
          lyrics={lyricCharacters}
          renderChord={renderChord}
        >
          {renderWord(token, row.lyricLineId, wordIndex)}
        </SpacedChordGroup>,
      );
      wordIndex += 1;
      continue;
    }
    parts.push(
      <div
        key={tokenIndex}
        className="relative inline-block max-w-full whitespace-normal pt-[1.5em] align-baseline [overflow-wrap:anywhere]"
      >
        {wordChords.map((chord) => (
          <ChordAtColumn
            key={`${chord.column}-${chord.value}`}
            anchor={chord}
            prefix={lyricCharacters.slice(tokenStart, chord.column).join("")}
            renderChord={renderChord}
          />
        ))}
        {renderWord(token, row.lyricLineId, wordIndex)}
      </div>,
    );
    wordIndex += 1;
  }

  return <>{parts}</>;
}

function SpacedChordGroup({ chords, start, lyrics, renderChord, children }: {
  chords: ChordAnchor[];
  start: number;
  lyrics: string[];
  renderChord: SongChartProps["renderChord"];
  children: ReactNode;
}) {
  const prefix = lyrics.slice(start, chords[0].column).join("");
  return (
    <div className="inline-block max-w-full align-baseline whitespace-normal [overflow-wrap:anywhere]">
      <div className="flex min-h-[1.5em] flex-wrap items-end">
        {chords.map((chord, index) => {
          const next = chords[index + 1];
          return (
            <div key={index} className="flex shrink-0 whitespace-pre">
              {index === 0 && prefix ? <span aria-hidden="true" className="invisible select-none">{prefix}</span> : null}
              <div className="grid">
                {next ? (
                  <span aria-hidden="true" className="invisible col-start-1 row-start-1 select-none">
                    {lyrics.slice(chord.column, next.column).join("")}
                  </span>
                ) : null}
                <div className="col-start-1 row-start-1 pr-[0.35em] [&>div]:min-h-0">
                  {chord.isSeparator ? chord.value : renderChord(chord.value)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {children}
    </div>
  );
}

function ChordAtColumn({ anchor, prefix, renderChord }: {
  anchor: ChordAnchor;
  prefix?: string;
  renderChord: SongChartProps["renderChord"];
}) {
  return (
    <div className={`absolute left-0 top-0 z-10 w-max whitespace-nowrap [&>div]:min-h-0 ${prefix ? "inline-flex" : "inline-block"}`}>
      {prefix ? <span aria-hidden="true" className="invisible select-none">{prefix}</span> : null}
      {anchor.isSeparator ? anchor.value : renderChord(anchor.value)}
    </div>
  );
}

function StandaloneRow({ row, renderChord, renderWord }: {
  row: Extract<ChartRow, { kind: "standalone" }>;
  renderChord: SongChartProps["renderChord"];
  renderWord: NonNullable<SongChartProps["renderWord"]>;
}) {
  const chords = getChordRowTokens(row.text).filter((token) => !token.isSeparator);
  if (chords.length) {
    return (
      <>
        {chords.map((chord, index) => {
          const precedingText = row.text.slice(chords[index - 1]?.end ?? 0, chord.index);
          return (
            <Fragment key={chord.index}>
              {precedingText}
              <div className="inline-block max-w-full align-baseline">{renderChord(chord.value)}</div>
            </Fragment>
          );
        })}
        {row.text.slice(chords.at(-1)?.end ?? 0)}
      </>
    );
  }

  let wordIndex = 0;
  const parts = row.text.match(/\[[^\]\r\n]+\]|\S+|\s+/gu) ?? [];
  const renderedParts: ReactNode[] = [];

  for (const [index, part] of parts.entries()) {
    if (!part.trim()) {
      renderedParts.push(<span key={index}>{part}</span>);
      continue;
    }
    if (part.startsWith("[") && part.endsWith("]")) {
      const value = part.slice(1, -1).trim();
      renderedParts.push(transposeChord(value, 0, "sharps")
        ? <div key={index} className="inline-block max-w-full align-baseline">{renderChord(value)}</div>
        : <strong key={index} className="inline-block max-w-full break-all">{value}</strong>);
      continue;
    }
    renderedParts.push(<span key={index}>{renderWord(part, row.id, wordIndex)}</span>);
    wordIndex += 1;
  }

  return <>{renderedParts}</>;
}

function getChartRows(lines: SongChartLine[]): ChartRow[] {
  const rows: ChartRow[] = [];
  const normalizedLines = lines.map((line) => ({
    ...line,
    chords: getChordAnchors(line.text, line.sourceText),
    text: expandTabs(line.text),
  }));

  for (let index = 0; index < normalizedLines.length; index += 1) {
    const line = normalizedLines[index];
    const nextLine = normalizedLines[index + 1];
    const { chords } = line;

    if (chords.length && nextLine?.text.trim() && !nextLine.chords.length && !getSectionTitle(nextLine.text) && !/\[[^\]\r\n]+\]/.test(nextLine.text)) {
      rows.push({ kind: "paired", id: line.id, lineIds: [line.id, nextLine.id], lyricLineId: nextLine.id, lyrics: nextLine.text, chords });
      index += 1;
      continue;
    }

    const inline = chords.length ? null : getInlineChordAnchors(line.text);
    if (inline) {
      rows.push({ kind: "paired", id: line.id, lineIds: [line.id], lyricLineId: line.id, lyrics: inline.lyrics, chords: inline.chords });
      continue;
    }

    rows.push({ kind: "standalone", id: line.id, lineIds: [line.id], text: line.text });
  }

  return rows;
}

function getInlineChordAnchors(line: string): { lyrics: string; chords: ChordAnchor[] } | null {
  const matches = [...line.matchAll(/\[([^\]\r\n]+)\]/g)];
  if (!matches.length || matches.some((match) => !transposeChord(match[1].trim(), 0, "sharps"))) return null;
  if (!line.replace(/\[[^\]\r\n]+\]/g, "").trim()) return null;

  let lyrics = "";
  let start = 0;
  const chords: ChordAnchor[] = [];

  for (const match of matches) {
    lyrics += line.slice(start, match.index);
    chords.push({ column: Array.from(lyrics).length, sourceLength: 1, value: match[1].trim() });
    start = match.index + match[0].length;
  }

  lyrics += line.slice(start);
  return { lyrics, chords };
}

function getChordAnchors(line: string, originalLine = line): ChordAnchor[] {
  const originalChords = getChordRowTokens(originalLine);
  return getChordRowTokens(line).map((chord, index) => ({
    column: originalChords[index]?.column ?? chord.column,
    sourceLength: Array.from(chord.value).length,
    value: chord.value,
    isSeparator: chord.isSeparator,
  }));
}

function expandTabs(line: string): string {
  let expanded = "";
  let column = 0;
  for (const character of line) {
    if (character === "\t") {
      const spaces = 4 - (column % 4);
      expanded += " ".repeat(spaces);
      column += spaces;
    } else {
      expanded += character;
      column += 1;
    }
  }
  return expanded;
}
