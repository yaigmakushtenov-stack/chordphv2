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

test("every inventoried icon-only X in app source uses the common plain control", () => {
  const labels = [];
  const labeledActions = [];
  for (const path of tsxFiles(decodeURIComponent(root.pathname))) {
    const source = readFileSync(path, "utf8");
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    if (!path.endsWith("/plain-x-control.tsx")) {
      assert.doesNotMatch(source, /&times;|&#215;|[✕✖]|[mM]6 6\s*[lL]?12 12|[mM]18 6\s*[lL]?-12 12/, path);
    }
    function visit(node) {
      if (ts.isJsxText(node) && !(ts.isJsxElement(node.parent) && node.parent.openingElement.tagName.getText(file) === "option")) assert.notEqual(node.getText(file).trim(), "×", path);
      if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(file) === "PlainXIcon") {
        const parent = node.parent;
        assert.ok(ts.isJsxElement(parent), path);
        const opening = parent.openingElement;
        const ariaLabel = attribute(opening, "aria-label", file);
        const className = attribute(opening, "className", file);
        assert.ok(ariaLabel, path);
        const otherContent = parent.children.filter(child => child !== node && !(ts.isJsxText(child) && !child.getText(file).trim()));
        if (otherContent.length) {
          assert.match(ariaLabel, /Exit setlist view|Remove .* tag/);
          labeledActions.push(ariaLabel);
        } else {
          assert.match(className, /plainXControlClass/, path);
          assert.doesNotMatch(className, /rounded-full|shadow-lg|hover:bg-\[#/, path);
          assert.ok(attribute(opening, "onClick", file) || opening.tagName.getText(file) === "StageExitControl", path);
          labels.push(ariaLabel);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(file);
  }
  assert.deepEqual(labels.sort(), [
    '"Close drawer"', '"Close drawer"', '"Close fullscreen chord performance view"', '"Close menu"', '"Close notifications"', '"Close offline editor"', '"Close player"', '"Close sections"', '"Close setlist picker"', '"Close setlist selection"', '"Close stage"', '"Clear A–B points"', '"Dismiss notification"',
    '{`Close ${panelTitle.toLowerCase()}`}', '{`Close ${selectedChord.value} chord`}', '{`Dismiss approval notice for ${title}`}', '{`Remove ${item.title} from setlist`}', '{`Remove ${row.title}`}',
  ].sort());
  assert.equal(labeledActions.length, 2);
});
