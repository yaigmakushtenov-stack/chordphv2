import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as jsxRuntime from "react/jsx-runtime";

function loadSource(path, dependencies, window) {
  const source = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const testModule = { exports: {} };
  new Function("require", "module", "exports", "window", outputText)((name) => {
    assert.ok(Object.hasOwn(dependencies, name), name);
    return dependencies[name];
  }, testModule, testModule.exports, window);
  return testModule.exports;
}

function fixture({ paused = false } = {}) {
  const states = [];
  const effects = [];
  const callbacks = [];
  let stateIndex = 0;
  let effectIndex = 0;
  let callbackIndex = 0;
  let pendingEffects = [];
  const equal = (left, right) => left?.length === right.length && right.every((value, index) => Object.is(value, left[index]));
  const react = {
    useState(initial) {
      const index = stateIndex++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
    },
    useCallback(callback, deps) {
      const index = callbackIndex++;
      if (!equal(callbacks[index]?.deps, deps)) callbacks[index] = { callback, deps };
      return callbacks[index].callback;
    },
    useEffect(effect, deps) {
      const index = effectIndex++;
      if (!equal(effects[index]?.deps, deps)) pendingEffects.push(() => {
        effects[index]?.cleanup?.();
        effects[index] = { deps, cleanup: effect() };
      });
    },
  };
  let nextFrame = 0;
  const frames = new Map();
  const window = {
    setTimeout: () => 1,
    clearTimeout: () => {},
    requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame: frame => frames.delete(frame),
  };
  const audio = new EventTarget();
  Object.assign(audio, { duration: 60, currentTime: 0, paused, seeking: false, preservesPitch: true, playbackRate: 1, playCalls: 0,
    play() { this.playCalls++; this.paused = false; this.dispatchEvent(new Event("play")); return Promise.resolve(); },
    pause() { this.paused = true; this.dispatchEvent(new Event("pause")); },
  });
  const store = loadSource("src/lib/client/audio-practice-store.ts", { react }, window);
  store.useAudioPracticePreferences = () => ({
    preferences: { speed: 1, markers: [] }, savePreferences: () => true,
  });
  const { useAudioPractice: runAudioPracticeHook } = loadSource("src/lib/client/use-audio-practice.ts", { react, "@/lib/client/audio-practice-store": store }, window);
  const audioRef = { current: audio };
  function render() {
    stateIndex = effectIndex = callbackIndex = 0;
    pendingEffects = [];
    const result = runAudioPracticeHook(audioRef, "fixture.mp3");
    const run = pendingEffects;
    pendingEffects = [];
    run.forEach(effect => effect());
    return result;
  }
  render();
  audio.dispatchEvent(new Event("loadedmetadata"));
  let practice = render();
  return {
    audio, frames,
    get practice() { return practice; },
    update() { practice = render(); return practice; },
    at(time) { audio.currentTime = time; },
    emit(event) { audio.dispatchEvent(new Event(event)); },
  };
}

test("selecting A then B immediately activates the loop and returns playing audio to A", () => {
  const f = fixture();
  f.at(5); f.practice.setStart(); f.update();
  assert.deepEqual(f.practice.loop, { start: 5, end: null, enabled: false });
  f.at(12); f.practice.setEnd();
  assert.equal(f.audio.currentTime, 5);
  f.update();
  assert.deepEqual(f.practice.loop, { start: 5, end: 12, enabled: true });
  assert.equal(f.practice.loopEnabled, true);
  assert.equal(f.audio.paused, false);
  assert.equal(f.audio.playCalls, 0);
  f.at(11.9); f.emit("timeupdate"); assert.equal(f.audio.currentTime, 11.9);
  f.at(12); f.emit("timeupdate"); assert.equal(f.audio.currentTime, 5);
  f.at(12.1);
  const callback = [...f.frames.values()][0]; callback();
  assert.equal(f.audio.currentTime, 5);
});

test("repeat toggle keeps both points, reactivation and clear behave as before", () => {
  const f = fixture();
  f.at(2); f.practice.setStart(); f.update();
  f.at(8); f.practice.setEnd(); f.update();
  f.practice.toggleLoop(); f.update();
  assert.deepEqual(f.practice.loop, { start: 2, end: 8, enabled: false });
  f.at(9); f.emit("timeupdate"); assert.equal(f.audio.currentTime, 9);
  f.practice.toggleLoop(); f.update();
  assert.equal(f.practice.loopEnabled, true);
  assert.equal(f.audio.currentTime, 2);
  f.practice.clearLoop(); f.update();
  assert.deepEqual(f.practice.loop, { start: null, end: null, enabled: false });
  f.at(9); f.emit("timeupdate"); assert.equal(f.audio.currentTime, 9);
});

test("invalid B never activates a loop; a paused selection stays paused at A", () => {
  const f = fixture({ paused: true });
  f.at(4); f.practice.setEnd(); f.update();
  assert.equal(f.practice.loopEnabled, false);
  assert.match(f.practice.message, /Set A first/);
  f.at(10); f.practice.setStart(); f.update();
  f.at(10.2); f.practice.setEnd(); f.update();
  assert.equal(f.practice.loopEnabled, false);
  assert.equal(f.practice.loop.end, null);
  assert.equal(f.audio.currentTime, 10.2);
  f.at(13); f.practice.setEnd(); f.update();
  assert.equal(f.practice.loopEnabled, true);
  assert.equal(f.audio.currentTime, 10);
  assert.equal(f.audio.paused, true);
  assert.equal(f.audio.playCalls, 0);
});

test("selecting a new A disarms the previous loop until a valid new B is chosen", () => {
  const f = fixture();
  f.at(2); f.practice.setStart(); f.update();
  f.at(8); f.practice.setEnd(); f.update();
  f.at(4); f.practice.setStart(); f.update();
  assert.equal(f.practice.loopEnabled, false);
  f.at(11); f.practice.setEnd(); f.update();
  assert.deepEqual(f.practice.loop, { start: 4, end: 11, enabled: true });
  assert.equal(f.audio.currentTime, 4);
});

function renderPracticeControls(practice) {
  let id = 0;
  const { AudioPracticeControls } = loadSource("src/components/shared/audio-practice-controls.tsx", {
    react: {
      useState: (initial) => [typeof initial === "boolean" ? true : initial, () => {}],
      useId: () => `fixture-${++id}`,
    },
    "react/jsx-runtime": jsxRuntime,
    "@/lib/client/audio-practice-store": { PRACTICE_SPEEDS: [0.5, 0.65, 0.75, 0.85, 1] },
  });
  return renderToStaticMarkup(createElement(AudioPracticeControls, { practice }));
}

function checkMarkerButtons(practice, expectedA, expectedB, expectedRepeat) {
  const markup = renderPracticeControls(practice);
  const marker = label => {
    const match = markup.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`));
    assert.ok(match, label);
    return match[0];
  };
  const a = marker("Set loop start A at current position");
  const b = marker("Set loop end B at current position");
  const repeat = marker(expectedRepeat ? "Turn A–B loop off" : "Turn A–B loop on");
  for (const [button, selected] of [[a, expectedA], [b, expectedB]]) {
    assert.ok(button.includes(`aria-pressed="${selected}"`));
    assert.ok(button.includes("rounded-full"));
    assert.equal(button.includes("bg-[#fff0f3]"), selected);
    assert.equal(button.includes("dark:bg-[#3a111d]"), selected);
    assert.equal(button.includes(" border-[#ed1746] "), selected);
  }
  assert.equal(/\sdisabled=""/.test(b), !expectedA);
  assert.ok(repeat.includes(`aria-pressed="${expectedRepeat}"`));
  assert.equal(repeat.includes("bg-[#ed1746]"), expectedRepeat);
}

test("marker highlights follow the actual A/B points, including A at zero and repeat off", () => {
  const f = fixture({ paused: true });
  checkMarkerButtons(f.practice, false, false, false);
  f.at(0); f.practice.setStart(); f.update();
  checkMarkerButtons(f.practice, true, false, false);
  f.at(0.2); f.practice.setEnd(); f.update();
  checkMarkerButtons(f.practice, true, false, false);
  f.at(8); f.practice.setEnd(); f.update();
  checkMarkerButtons(f.practice, true, true, true);
  f.practice.toggleLoop(); f.update();
  checkMarkerButtons(f.practice, true, true, false);
  f.at(10); f.practice.setStart(); f.update();
  checkMarkerButtons(f.practice, true, false, false);
  f.practice.clearLoop(); f.update();
  checkMarkerButtons(f.practice, false, false, false);
});

test("loading a saved loop highlights both markers and repeat", () => {
  const f = fixture({ paused: true });
  f.practice.loadMarker({ id: "fixture", label: "Chorus", start: 3, end: 14 }); f.update();
  checkMarkerButtons(f.practice, true, true, true);
});
