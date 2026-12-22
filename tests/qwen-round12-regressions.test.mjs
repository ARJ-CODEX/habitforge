/* Qwen round-12 regressions. Copyright (c) A.R.J. All rights reserved. */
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
const state = (habits, checkins = {}) =>
  Core.normalizeState({ habits, checkins, goals: [], dailyNotes: {} });
const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to));
const PROTO_IDS = ["toString", "valueOf", "hasOwnProperty", "isPrototypeOf",
  "propertyIsEnumerable", "toLocaleString", "__defineGetter__", "__lookupGetter__"];
const entry = { status: "done", value: 1, note: "", updatedAt: 2 };

test("M1 prototype-named habit ids keep check-ins through setCheckin and reload", () => {
  // Real setCheckin from app.js, worst case: a plain-object checkins map
  // (e.g. from a JSON snapshot), where state.checkins["toString"] would
  // resolve to the inherited function under a truthiness guard.
  const sandbox = { console, state: null, save() { return true; } };
  vm.createContext(sandbox);
  vm.runInContext(slice("function setCheckin", "function checkinAllowed") +
    "\n;this.__setCheckin = setCheckin;", sandbox);
  for (const id of PROTO_IDS) {
    const s = state([habit(id)]);
    sandbox.state = { ...s, checkins: {} }; // plain map, no own entry yet
    sandbox.__setCheckin(s.habits[0], "2026-01-02", { status: "done", value: 1, note: "" });
    assert.ok(Object.prototype.hasOwnProperty.call(sandbox.state.checkins, id),
      `${id}: check-in stored as an own entry, not on the inherited function`);
    assert.equal(Object.prototype[id]["2026-01-02"], undefined,
      `${id}: Object.prototype not polluted`);
    const reloaded = Core.deserializeState(Core.serializeState(sandbox.state, true));
    assert.equal(reloaded.checkins[id]["2026-01-02"].status, "done",
      `${id}: check-in survives save + reload`);
    // Clearing removes the own entry again.
    sandbox.__setCheckin(s.habits[0], "2026-01-02", null);
    assert.equal(Object.prototype.hasOwnProperty.call(sandbox.state.checkins, id), false,
      `${id}: cleared check-in leaves no entry`);
  }
});

test("M1 prototype-named ids survive import, merge, external merge, and undo", () => {
  for (const id of PROTO_IDS) {
    const withCheckin = state([habit(id)], { [id]: { "2026-01-02": entry } });
    assert.ok(Object.prototype.hasOwnProperty.call(withCheckin.checkins, id),
      `${id}: normalize keeps an own check-in entry`);
    const empty = state([habit(id)]);
    assert.equal(Core.mergeStates(empty, withCheckin).checkins[id]["2026-01-02"].status,
      "done", `${id}: backup merge keeps the check-in`);
    assert.equal(Core.mergeExternal(empty, empty, withCheckin).checkins[id]["2026-01-02"].status,
      "done", `${id}: other-tab merge keeps the check-in`);
    // Created while an Undo toast was up: undo re-applies the diff.
    assert.equal(Core.undoSnapshot(empty, empty, withCheckin).checkins[id]["2026-01-02"].status,
      "done", `${id}: undo re-apply keeps the check-in`);
    const backup = JSON.stringify(Core.exportState(withCheckin));
    assert.equal(Core.parseImport(backup).checkins[id]["2026-01-02"].status, "done",
      `${id}: export/import round-trip keeps the check-in`);
    assert.equal(Object.prototype[id]["2026-01-02"], undefined,
      `${id}: Object.prototype not polluted`);
  }
});

/* Real load()/save()/storageBanner() from app.js over a fake store. */
function runApp(store) {
  const toasts = [];
  const confirms = [];
  const sandbox = {
    console, Core, setTimeout, clearTimeout,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = v; },
      removeItem: (k) => { delete store[k]; }
    },
    h: (tag, attrs = {}, ...children) => ({ tag, attrs, children: children.flat(9) }),
    btn: (label, cls, onclick) => ({ label, cls, onclick }),
    toast: (msg) => toasts.push(msg),
    render() {}, scheduleNativeReminders() {}, exportBackup() {},
    download: async () => true,
    confirmAction: (message, action, always, labels) =>
      confirms.push({ message, action, always, labels })
  };
  vm.createContext(sandbox);
  vm.runInContext(
    'const STORE_KEY = "habitforge.v1"; const CORRUPT_KEY = "habitforge.corrupt-backup";' +
    "let storageError = false, recoveredCorrupt = false, corruptRaw = null, corruptPreserved = true;" +
    "let corruptNewerVersion = false, newerVersionBlocked = false;" +
    "let state = null, lastSynced = '', statsCache = new Map(), saveTimer = null, pendingExternal = null;" +
    slice("function isNewerVersionRaw", "let state = load();") +
    slice("function save(", "/* ---------- DOM helpers") +
    slice("function storageBanner", "/* ---------- Navigation") +
    ";this.__api = { loadAndSet: () => { state = load(); return state; }, save, storageBanner," +
    " flags: () => ({ recoveredCorrupt, corruptPreserved, corruptNewerVersion," +
    " newerVersionBlocked, storageError }) };",
    sandbox);
  return { api: sandbox.__api, toasts, confirms };
}
const stringsOf = (node, out = []) => {
  if (typeof node === "string") out.push(node);
  else if (node && Array.isArray(node.children)) node.children.forEach((c) => stringsOf(c, out));
  return out;
};
const buttonOf = (node, label) => {
  if (!node || typeof node !== "object") return null;
  if (node.label === label) return node;
  for (const c of node.children || []) { const found = buttonOf(c, label); if (found) return found; }
  return null;
};

test("M2 newer-version store blocks saving and Dismiss confirms before deleting", () => {
  const newer = JSON.stringify({ version: String(Core.VERSION + 1),
    habits: [habit("future")], checkins: {}, goals: [], dailyNotes: {} });
  const store = { "habitforge.v1": newer };
  const { api, toasts, confirms } = runApp(store);
  const loaded = api.loadAndSet();
  assert.equal(loaded.habits.length, 3, "samples shown while newer data is quarantined");
  assert.deepEqual(
    (({ recoveredCorrupt, corruptPreserved, corruptNewerVersion, newerVersionBlocked }) =>
      ({ recoveredCorrupt, corruptPreserved, corruptNewerVersion, newerVersionBlocked }))(api.flags()),
    { recoveredCorrupt: true, corruptPreserved: true,
      corruptNewerVersion: true, newerVersionBlocked: true });
  assert.equal(store["habitforge.corrupt-backup"], newer, "recovery copy kept");

  // First user action must not overwrite the newer original with samples.
  assert.equal(api.save(true), false, "saving paused while newer data is in the store");
  assert.equal(store["habitforge.v1"], newer, "newer original byte-for-byte intact");
  assert.match(toasts.at(-1), /newer HabitForge version/);
  assert.match(toasts.at(-1), /Update HabitForge/);

  const banner = api.storageBanner();
  const text = stringsOf(banner).join(" ");
  assert.match(text, /written by a newer HabitForge version/);
  assert.match(text, /It is not damaged/);
  assert.ok(buttonOf(banner, "Download newer-version original"), "honest download label");

  // Dismiss asks first; cancelling (not running the action) keeps everything.
  buttonOf(banner, "Dismiss").onclick();
  assert.equal(confirms.length, 1, "dismiss confirms even though a copy was stored");
  assert.match(confirms[0].message, /permanently deletes your newer-version/);
  assert.equal(confirms[0].labels.confirm, "Delete newer-version data");
  assert.equal(store["habitforge.v1"], newer, "cancel path leaves the original intact");
  assert.equal(store["habitforge.corrupt-backup"], newer, "cancel path keeps the copy");

  // Confirming is the explicit overwrite: copy deleted, saving resumes.
  confirms[0].action();
  assert.equal(store["habitforge.corrupt-backup"], undefined, "recovery copy deleted");
  assert.notEqual(store["habitforge.v1"], newer, "saving resumed over the store");
  assert.equal(Core.deserializeState(store["habitforge.v1"]).habits.length, 3);
  assert.equal(api.flags().newerVersionBlocked, false);
});

test("M2 orphan newer-version copy confirms on Dismiss; damaged copy still dismisses directly", () => {
  const good = Core.serializeState(state([habit("a")]), true);
  const newer = JSON.stringify({ version: Core.VERSION + 1, habits: [habit("future")] });
  const store = { "habitforge.v1": good, "habitforge.corrupt-backup": newer };
  const { api, confirms } = runApp(store);
  api.loadAndSet();
  assert.equal(api.flags().corruptNewerVersion, true);
  assert.equal(api.flags().newerVersionBlocked, false,
    "readable current store is not blocked by an orphan copy");
  assert.equal(api.save(true), true, "current data still saves");
  assert.equal(store["habitforge.corrupt-backup"], newer, "saving does not touch the copy");
  buttonOf(api.storageBanner(), "Dismiss").onclick();
  assert.equal(confirms.length, 1, "deleting the newer copy confirms first");
  assert.equal(store["habitforge.corrupt-backup"], newer, "copy intact until confirmed");
  confirms[0].action();
  assert.equal(store["habitforge.corrupt-backup"], undefined);

  // Neighbor: a genuinely damaged recovery copy keeps the old behavior.
  const damagedStore = { "habitforge.v1": good, "habitforge.corrupt-backup": "{damaged" };
  const damaged = runApp(damagedStore);
  damaged.api.loadAndSet();
  assert.equal(damaged.api.flags().corruptNewerVersion, false);
  buttonOf(damaged.api.storageBanner(), "Dismiss").onclick();
  assert.equal(damaged.confirms.length, 0, "damaged copy dismiss needs no extra confirm");
  assert.equal(damagedStore["habitforge.corrupt-backup"], undefined);
});
