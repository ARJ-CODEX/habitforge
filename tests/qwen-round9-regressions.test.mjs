/* Qwen round-9 regressions. Copyright (c) A.R.J. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Core = require("../core.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const habit = (id, extra = {}) => ({ id, name: id, type: "binary", schedule: "daily",
  startDate: "2026-01-01", ...extra });
const state = (habits, checkins = {}, dailyNotes = {}) =>
  Core.normalizeState({ habits, checkins, goals: [], dailyNotes });

test("F8 guide contents and skip link create no fragment history entries", () => {
  assert.doesNotMatch(app, /href: "#guide-"/, "no #guide-* anchor links");
  const guide = app.slice(app.indexOf("function renderGuide"), app.indexOf("function settingRow"));
  assert.match(guide, /scrollIntoView\(\)/, "guide contents scroll in-page");
  assert.match(app, /skipLink\.addEventListener\("click", \(e\) => \{\s*\n\s*e\.preventDefault\(\);/,
    "skip link focuses main without a #main entry");
  // The popstate guard itself, exercised on real hashes.
  const guard = app.match(/\/\^#\(guide-\\d\+\|main\)\$\//);
  assert.ok(guard, "fragment popstate guard present");
  const re = /^#(guide-\d+|main)$/;
  for (const hash of ["#guide-0", "#guide-12", "#main"]) assert.ok(re.test(hash), hash);
  for (const hash of ["", "#today", "#guide-", "#mainx"]) assert.ok(!re.test(hash), hash || "(empty)");
  const pop = app.slice(app.indexOf('addEventListener("popstate"'), app.indexOf('addEventListener("keydown"'));
  assert.ok(pop.indexOf("guide-\\d+") < pop.indexOf('view = (e.state'),
    "fragment entries return before the view reset");
});

test("F3 held other-tab change merges before an editor save writes", () => {
  // Source order: the merge happens inside save()'s write, before setItem.
  const save = app.slice(app.indexOf("function save("), app.indexOf("/* ---------- DOM helpers"));
  assert.ok(save.indexOf("if (pendingExternal)") > -1 &&
    save.indexOf("if (pendingExternal)") < save.indexOf("localStorage.setItem(STORE_KEY"),
    "held external merged before the storage write");
  // The lost-update sequence, replayed with the real merge: baseline is
  // shared, the other tab checks in habit a (held while this tab's editor
  // is open), this tab renames habit b and saves. Merging at save keeps
  // both; the other tab then adopts the merged write and its next save
  // cannot lose the held check-in.
  const baseline = state([habit("a"), habit("b")]);
  const external = state([habit("a"), habit("b")],
    { a: { "2026-01-02": { status: "done", value: 1, updatedAt: 2 } } });
  const current = state([habit("a"), habit("b", { name: "Renamed" })]);
  const written = Core.mergeExternal(baseline, current, external);
  assert.ok(written.checkins.a["2026-01-02"], "held check-in survives the editor save");
  assert.equal(written.habits.find((x) => x.id === "b").name, "Renamed", "editor edit survives");
  const nextExternal = state(written.habits, written.checkins, { "2026-01-03": "later" });
  const flushed = Core.mergeExternal(baseline, written, nextExternal);
  assert.ok(flushed.checkins.a["2026-01-02"], "held change still present after the next save");
  assert.equal(flushed.dailyNotes["2026-01-03"], "later");
});

function runLoad(store, { failCorruptWrite = false } = {}) {
  const loadSrc = app.slice(app.indexOf("function isNewerVersionRaw"), app.indexOf("let state = load();"));
  const sandbox = {
    Core,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => {
        if (failCorruptWrite && k === "habitforge.corrupt-backup") throw new Error("quota");
        store[k] = v;
      }
    }
  };
  vm.createContext(sandbox);
  return vm.runInContext(
    'const STORE_KEY = "habitforge.v1"; const CORRUPT_KEY = "habitforge.corrupt-backup";' +
    "let storageError = false, recoveredCorrupt = false, corruptRaw = null, corruptPreserved = true;" +
    "let corruptNewerVersion = false, newerVersionBlocked = false;" +
    loadSrc +
    ";({ loaded: load(), recovered: recoveredCorrupt, raw: corruptRaw, preserved: corruptPreserved," +
    " newer: corruptNewerVersion, blocked: newerVersionBlocked })",
    sandbox);
}

test("F1 orphaned recovery copy is reachable again after reload", () => {
  const good = Core.serializeState(state([habit("a")]), true);
  // Fresh data saved over the damaged store; recovery copy still on device.
  const orphan = runLoad({ "habitforge.v1": good, "habitforge.corrupt-backup": "{damaged" });
  assert.equal(orphan.recovered, true, "banner returns after reload");
  assert.equal(orphan.raw, "{damaged", "damaged original downloadable again");
  assert.equal(orphan.preserved, true);
  assert.deepEqual(orphan.loaded.habits.map((x) => x.id), ["a"], "current data still loads");
  // No store at all, recovery copy present.
  const bare = runLoad({ "habitforge.corrupt-backup": "{damaged" });
  assert.equal(bare.recovered, true);
  assert.equal(bare.raw, "{damaged");
  // Clean device: no false warning.
  const clean = runLoad({ "habitforge.v1": good });
  assert.equal(clean.recovered, false);
  // Damaged store whose recovery copy cannot be written: sole copy.
  const sole = runLoad({ "habitforge.v1": "{damaged" }, { failCorruptWrite: true });
  assert.equal(sole.recovered, true);
  assert.equal(sole.preserved, false, "sole-copy state reaches the banner");
});

test("F1 dismissing the sole damaged copy confirms; dismiss deletes the recovery copy", () => {
  const banner = app.slice(app.indexOf("function storageBanner"), app.indexOf("/* ---------- Navigation"));
  assert.match(banner, /else if \(!corruptPreserved\) confirmAction\(/,
    "sole-copy dismiss asks before overwriting");
  assert.match(banner, /confirm: "Overwrite damaged data", cancel: "Keep it"/);
  assert.match(banner, /localStorage\.removeItem\(CORRUPT_KEY\)/,
    "dismiss clears the recovery copy so the banner does not resurrect");
  assert.ok(banner.indexOf("removeItem(CORRUPT_KEY)") < banner.indexOf("save(true)"),
    "recovery copy cleared before saving resumes");
});
