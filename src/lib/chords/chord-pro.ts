import { CHORD_SYMBOL_PATTERN, normalizeChordSymbol } from "@/data/chords/normalize";

export type AccidentalPreference = "sharps" | "flats";

export function getKeyAccidentals(key: string): AccidentalPreference {
  return /^(?:[A-G][b♭]|F$)/.test(key) ? "flats" : "sharps";
}

export function getChartKey(originalKey: string, semitones: number): string {
  if (semitones % 12 === 0) return originalKey;
  const preference = /[♯#]/.test(originalKey) ? "sharps" : "flats";
  const transposed = transposeChord(originalKey, semitones, preference);
  return transposed ?? originalKey;
}

const SHARP_NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_NOTES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const NOTE_INDEX: Record<string, number> = {
  C: 0,
  "B#": 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  "E#": 5,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

const BRACKETED_CHORD = /\[([^\]\r\n]+)\]/g;
const DASH_SEPARATOR = /^[-\u2010-\u2014\u2212]+$/u;

export function getChordRootPitch(chord: string): number | null {
  const symbol = normalizeChordSymbol(splitVariationSuffix(chord).symbol);
  const match = symbol && CHORD_SYMBOL_PATTERN.exec(symbol);
  return match ? (NOTE_INDEX[match[1] + match[2]] ?? null) : null;
}

export function getCapoFret(soundingKey: string, shape: string): number | null {
  const soundingPitch = getChordRootPitch(soundingKey);
  const shapePitch = getChordRootPitch(shape);
  return soundingPitch === null || shapePitch === null
    ? null
    : (soundingPitch - shapePitch + 12) % 12;
}

type ChordRowToken = { index: number; end: number; column: number; value: string; isSeparator?: true };

export function getChordRowTokens(line: string): ChordRowToken[] {
  const tokens: ChordRowToken[] = [];
  let column = 0;
  for (const match of line.matchAll(/\[([^\]\r\n]+)\]|\|[:|]*|:\||\s+|[^\s|:\[\]]+|./gu)) {
    const [text, bracketed] = match;
    if (/^\s+$|^:?\|[:|]*$/.test(text)) {
      for (const character of text) {
        column += character === "\t" ? 4 - (column % 4) : 1;
      }
      continue;
    }

    const end = match.index + text.length;
    if (DASH_SEPARATOR.test(text)) {
      tokens.push({ index: match.index, end, column, value: text, isSeparator: true });
      column += text.length;
      continue;
    }

    const value = (bracketed ?? text).trim().replace(/[\u200B-\u200D\uFEFF]/g, "");
    if (!bracketed && (line[match.index - 1] === "]" || line[end] === "[")) return [];
    if (!transposeChord(value, 0, "sharps")) return [];
    tokens.push({ index: match.index, end, column, value });
    column += Array.from(value).length;
  }

  if (!tokens.some((token) => !token.isSeparator)) return [];
  if (tokens.length === 1 && /^[a-g]m?$/.test(tokens[0].value) && line.trim() === tokens[0].value) return [];
  return tokens;
}

export function transposeChordPro(
  source: string,
  semitones: number,
  preference: AccidentalPreference,
): string {
  return source.split("\n").map((line) => {
    const chords = getChordRowTokens(line).filter((token) => !token.isSeparator);
    if (!chords.length) {
      return line.replace(BRACKETED_CHORD, (match, value: string) => {
        const transposed = transposeChord(value.trim(), semitones, preference);
        return transposed ? "[" + transposed + "]" : match;
      });
    }

    let result = "";
    let start = 0;
    for (const chord of chords) {
      const transposed = transposeChord(chord.value, semitones, preference) ?? chord.value;
      result += line.slice(start, chord.index) + "[" + transposed + "]";
      start = chord.end;
    }
    return result + line.slice(start);
  }).join("\n");
}

export function transposeChord(
  chord: string,
  semitones: number,
  preference: AccidentalPreference,
): string | null {
  const parsedChord = splitVariationSuffix(chord);
  const normalizedSymbol = normalizeChordSymbol(parsedChord.symbol);
  const match = normalizedSymbol ? CHORD_SYMBOL_PATTERN.exec(normalizedSymbol) : null;

  if (!match) {
    return null;
  }

  const [, root, accidental, quality, bassRoot, bassAccidental] = match;
  const transposedRoot = transposeNote(`${root}${accidental}`, semitones, preference);

  if (!transposedRoot) {
    return null;
  }

  if (!bassRoot) {
    return `${transposedRoot}${quality}${parsedChord.variationSuffix}`;
  }

  const transposedBass = transposeNote(
    `${bassRoot}${bassAccidental}`,
    semitones,
    preference,
  );

  return transposedBass
    ? `${transposedRoot}${quality}/${transposedBass}${parsedChord.variationSuffix}`
    : null;
}

export function splitVariationSuffix(chord: string): {
  symbol: string;
  variationNumber: number | null;
  variationSuffix: string;
} {
  const match = /^(.*)\/([1-9]\d*)$/.exec(chord.trim());

  if (!match || (chord.trim().endsWith("6/9") && normalizeChordSymbol(chord))) {
    return {
      symbol: chord,
      variationNumber: null,
      variationSuffix: "",
    };
  }

  return {
    symbol: match[1],
    variationNumber: Number(match[2]),
    variationSuffix: `/${match[2]}`,
  };
}

function transposeNote(
  note: string,
  semitones: number,
  preference: AccidentalPreference,
): string | null {
  const noteIndex = NOTE_INDEX[note];

  if (noteIndex === undefined) {
    return null;
  }

  const normalizedIndex = (noteIndex + semitones % 12 + 12) % 12;
  return (preference === "flats" ? FLAT_NOTES : SHARP_NOTES)[normalizedIndex];
}
