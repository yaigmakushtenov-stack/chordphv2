import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const react = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function loadSource(path, dependencies = {}) {
  const source = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const testModule = { exports: {} };
  new Function("require", "module", "exports", outputText)((name) => {
    assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
    return dependencies[name];
  }, testModule, testModule.exports);
  return testModule.exports;
}

const { GUITAR_CHORDS } = loadSource("src/data/chords/guitar.ts");
const { normalizeChordSymbol } = loadSource("src/data/chords/normalize.ts");
const jsxRuntime = require("react/jsx-runtime");
const { ChordDiagram } = loadSource("src/components/shared/chords/chord-diagram.tsx", {
  "react/jsx-runtime": jsxRuntime,
});
const { ChordCard } = loadSource("src/components/shared/chords/chord-card.tsx", {
  react,
  "react/jsx-runtime": jsxRuntime,
  "@/components/shared/chords/chord-diagram": { ChordDiagram },
});

const pitches = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, B: 11 };
const tuning = [40, 45, 50, 55, 59, 64];
const cases = [
  { symbol: "E/D", aliases: [], tones: ["E", "G#", "B", "D"], bass: "D", first: ["x", "x", 0, 1, 0, 0] },
  { symbol: "E/G#", aliases: ["E/Ab"], tones: ["E", "G#", "B"], bass: "G#", first: [4, "x", 2, 1, 0, 0] },
  { symbol: "C#sus4/G#", aliases: ["Dbsus4/Ab", "C#sus/G#"], tones: ["C#", "F#", "G#"], bass: "G#", first: [4, 4, 4, 6, "x", "x"] },
  { symbol: "F#m7/E", aliases: ["Gbm7/E"], tones: ["F#", "A", "C#", "E"], bass: "E", first: [0, "x", 4, 2, 2, 2] },
  { symbol: "B/D#", aliases: ["B/Eb"], tones: ["B", "D#", "F#"], bass: "D#", first: ["x", 6, 4, 4, 4, "x"] },
  { symbol: "A/C#", aliases: ["A/Db"], tones: ["A", "C#", "E"], bass: "C#", first: ["x", 4, 2, 2, 2, 0] },
];

for (const entry of cases) {
  test(`${entry.symbol} has playable, correctly voiced guitar diagrams`, () => {
    const normalized = normalizeChordSymbol(entry.symbol);
    const matches = GUITAR_CHORDS.filter((chord) => chord.symbol === normalized);
    assert.equal(matches.length, 1);
    const chord = matches[0];
    for (const alias of entry.aliases) {
      assert.equal(normalizeChordSymbol(alias), normalized);
    }
    assert.equal(chord.variations.length, 2);
    assert.deepEqual(chord.variations[0].frets, entry.first);
    assert.equal(new Set(chord.variations.map((v) => v.id)).size, chord.variations.length);

    for (const [variationIndex, variation] of chord.variations.entries()) {
      assert.equal(variation.frets.length, 6);
      assert.equal(variation.fingers.length, 6);
      const notes = variation.frets.flatMap((fret, i) => {
        if (fret === "x" || fret === 0) {
          assert.equal(variation.fingers[i], null);
          return fret === "x" ? [] : [tuning[i]];
        }
        assert.ok(Number.isInteger(fret) && fret >= (variation.baseFret ?? 1));
        assert.ok(fret < (variation.baseFret ?? 1) + 5);
        assert.ok([1, 2, 3, 4, "T"].includes(variation.fingers[i]));
        return [tuning[i] + fret];
      });
      assert.equal(Math.min(...notes) % 12, pitches[entry.bass]);
      assert.deepEqual(new Set(notes.map((note) => note % 12)), new Set(entry.tones.map((note) => pitches[note])));

      for (const barre of variation.barres ?? []) {
        for (let string = barre.fromString; string >= barre.toString; string--) {
          const index = 6 - string;
          assert.ok(typeof variation.frets[index] === "number" && variation.frets[index] >= barre.fret);
          if (variation.frets[index] === barre.fret) assert.equal(variation.fingers[index], barre.finger);
        }
      }
      const markup = renderToStaticMarkup(react.createElement(ChordCard, {
        chord, displaySymbol: entry.symbol, compact: true, selectedVariationIndex: variationIndex,
      }));
      assert.ok(markup.includes(`${entry.symbol} guitar chord diagram`));
      assert.ok(markup.includes("<svg"));
      assert.ok(!markup.includes("No guitar fingering available"));
    }
  });
}
