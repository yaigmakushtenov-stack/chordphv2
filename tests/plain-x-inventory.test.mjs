import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import ts from "typescript";

const root = new URL("../src/", import.meta.url);
const shared = readFileSync(new URL("components/shared/plain-x-control.tsx", root), "utf8");

function* tsxFiles(folder) {
  for (const item of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, item.name);
    if (item.isDirectory() && item.name !== "generated") yield* tsxFiles(path);
    else if (item.name.endsWith(".tsx")) yield path;
  }
}

function attribute(element, name, file) {
  const prop = element.attributes.properties.find(item => ts.isJsxAttribute(item) && item.name.getText(file) === name);
  return prop?.initializer?.getText(file) ?? "";
}

test("plain X primitive has an unframed 44px target, glyph only, keyboard focus and disabled state", () => {
  const classes = shared.match(/plainXControlClass = "([^"]+)"/)?.[1] ?? "";
  for (const required of ["size-11", "rounded-none", "border-0", "bg-transparent", "shadow-none", "hover:bg-transparent", "focus-visible:outline-2", "disabled:opacity-40"]) {
    assert.ok(classes.split(" ").includes(required), required);
  }
  assert.match(shared, /<svg aria-hidden="true"/);
  assert.match(shared, /<path d="M6 6l12 12M18 6L6 18"\s*\/>/);
  assert.doesNotMatch(shared, /<(?:circle|rect|ellipse)\b/);
});

const functionalXControls = new Map([
  ['"Clear A–B points"', { className: /buttonClassName/, action: /practice\.clearLoop/ }],
  ['{`Remove ${item.title} from setlist`}', { className: /rounded-full/, action: /handleRemoveTrack/ }],
  ['{`Remove ${row.title}`}', { className: /controlClass/, action: /onRemove/ }],
  ['{`Remove ${tag} tag`}', { className: /rounded-full/, action: /toggleTag/ }],
  ['"Exit setlist view"', { className: /rounded-full/, href: /href/ }],
]);

function enclosingControl(node, file) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isJsxElement(parent) && ["button", "Link", "StageExitControl"].includes(parent.openingElement.tagName.getText(file))) {
      return parent.openingElement;
    }
  }
  return null;
}

test("only actual close and dismiss controls use the shared plain X; functional controls retain their original styles", () => {
  const labels = [];
  const functionalLabels = [];
  for (const path of tsxFiles(decodeURIComponent(root.pathname))) {
    const source = readFileSync(path, "utf8");
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    function visit(node) {
      if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(file) === "PlainXIcon") {
        const control = enclosingControl(node, file);
        assert.ok(control, path);
        const ariaLabel = attribute(control, "aria-label", file);
        const className = attribute(control, "className", file);
        assert.match(ariaLabel, /Close |Dismiss /, path);
        assert.match(className, /plainXControlClass/, path);
        assert.doesNotMatch(className, /rounded-full|shadow-lg|hover:bg-\[#/, path);
        assert.ok(attribute(control, "onClick", file) || control.tagName.getText(file) === "StageExitControl", path);
        labels.push(ariaLabel);
      } else {
        const rawX = ts.isJsxText(node) && /^(?:×|&times;|&#215;|✕|✖)$/.test(node.getText(file).trim());
        const svgX = ts.isJsxSelfClosingElement(node) && node.tagName.getText(file) === "path" && /[mM]6 6\s*[lL]?12 12|[mM]18 6\s*[lL]?-12 12/.test(attribute(node, "d", file));
        if ((rawX || svgX) && !path.endsWith("/plain-x-control.tsx")) {
          if (!(ts.isJsxElement(node.parent) && node.parent.openingElement.tagName.getText(file) === "option")) {
            const control = enclosingControl(node, file);
            assert.ok(control, path);
            const ariaLabel = attribute(control, "aria-label", file);
            const className = attribute(control, "className", file);
            const expected = functionalXControls.get(ariaLabel);
            assert.ok(expected, `Unclassified X: ${path}, ${ariaLabel}`);
            assert.match(className, expected.className, path);
            assert.doesNotMatch(className, /plainXControlClass/, path);
            if (expected.action) assert.match(attribute(control, "onClick", file), expected.action, path);
            if (expected.href) assert.match(attribute(control, "href", file), expected.href, path);
            functionalLabels.push(ariaLabel);
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(file);
  }
  assert.deepEqual(labels.sort(), [
    '"Close drawer"', '"Close drawer"', '"Close fullscreen chord performance view"', '"Close menu"', '"Close notifications"', '"Close offline editor"', '"Close player"', '"Close sections"', '"Close setlist picker"', '"Close setlist selection"', '"Close stage"', '"Dismiss notification"',
    '{`Close ${panelTitle.toLowerCase()}`}', '{`Close ${selectedChord.value} chord`}', '{`Dismiss approval notice for ${title}`}',
  ].sort());
  assert.deepEqual(functionalLabels.sort(), [...functionalXControls.keys()].sort());
  const practice = readFileSync(new URL("components/shared/audio-practice-controls.tsx", root), "utf8");
  const offline = readFileSync(new URL("app/offline/_components/offline-edit-dialog.tsx", root), "utf8");
  assert.match(practice, /const buttonClassName = ".*rounded-full.*"/);
  assert.match(offline, /const controlClass = ".*rounded-full.*"/);
});
