/* HabitForge A.R.J links menu-only regression (2026-12-26).
   Bug: the rail icon set + copy line rendered inside the phone bottom
   nav, stacked above the nav items, despite the menu-only claim.
   Law: no footer bar in any state, no reserved footer strip, exactly
   one icon set visible per state -- desktop side-menu footer, or the
   Support panel on phones (reachable from the bottom nav).
   Copyright (c) A.R.J. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const index = read("index.html");
const app = read("app.js");
const css = read("style.css");

test("no footer bar element or reserved footer strip anywhere", () => {
  assert.doesNotMatch(index, /arj-footer/);
  assert.doesNotMatch(css, /arj-footer|--arj-strip|--arj-bar/);
  assert.doesNotMatch(app, /arj-footer/);
});

test("index.html carries exactly one static icon set, in the rail menu", () => {
  const sets = index.match(/class="arj-links"/g) || [];
  assert.equal(sets.length, 1);
  const rail = index.slice(index.indexOf('id="rail"'), index.indexOf('id="main"'));
  assert.match(rail, /class="arj-links"/);
  assert.match(rail, /arj-copy rail-copy">© A\.R\.J</);
});

test("phone CSS hides rail icons/copy above the bottom nav", () => {
  const phone = css.slice(css.lastIndexOf("@media(max-width:820px)"));
  assert.match(phone, /#rail \.arj-links,#rail \.rail-copy\{display:none\}/);
  // Only the bottom nav itself is reserved; the old icon strip is gone.
  assert.match(phone, /body\{padding-bottom:calc\(72px \+ env\(safe-area-inset-bottom\)\)\}/);
  assert.doesNotMatch(phone, /padding-bottom:1[0-9][0-9]px/);
});

test("panel set is phone-only, so desktop never shows two sets", () => {
  assert.match(css, /\.arj-panel\{display:none\}/);
  const phone = css.slice(css.lastIndexOf("@media(max-width:820px)"));
  assert.match(phone, /\.arj-panel\{display:block/);
});

test("phone set lives in the Support panel, cloned from the rail set", () => {
  assert.match(app, /function arjPanelLinks\(\)/);
  assert.match(app, /querySelector\("#rail \.arj-links"\)/);
  assert.match(app, /cloneNode\(true\)/);
  const supportPanel = app.slice(app.indexOf("function renderSupport"), app.indexOf("function renderGuide"));
  assert.match(supportPanel, /arjPanelLinks\(\)/);
  assert.match(supportPanel, /support\.append\(panelLinks\)/);
  assert.doesNotMatch(app + read("guide.js") + read("GUIDE.md"), /menu or footer/);
});
