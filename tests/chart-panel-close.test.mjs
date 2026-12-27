import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const code = readFileSync(new URL("../src/components/shared/chart-playback-toolbar.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/components/shared/chart-playback-toolbar.module.css", import.meta.url), "utf8");

test("shared key, auto-scroll and chart display panels use the accessible plain close control", () => {
  assert.match(code, /panelTitle = panel === "key" \? "Song key" : panel === "scroll" \? "Auto scroll" : "Chart display"/);
  assert.match(code, /<button type="button" aria-label=\{\x60Close \$\{panelTitle\.toLowerCase\(\)\}\x60\} onClick=\{closePanel\} className=\{\x60\$\{plainXControlClass\} \$\{styles\.panelClose\}\x60\}><PlainXIcon \/><\/button>/);
  assert.equal((code.match(/\$\{styles\.panelClose\}/g) ?? []).length, 1);
  const close = css.match(/\.toolbar \.panel button\.panelClose,\s*\.toolbar \.panel button\.panelClose:hover:not\(:disabled\)\s*\{([^}]+)\}/)?.[1] ?? "";
  assert.match(close, /width:\s*44px/);
  assert.match(close, /height:\s*44px/);
  assert.match(close, /border:\s*0;/);
  assert.match(close, /background:\s*transparent/);
  assert.match(close, /box-shadow:\s*none/);
  assert.match(css, /\.panel button[^\n]*:focus-visible/);
  assert.match(css, /border-radius:\s*9999px/);
});
