/* Qwen round-13 regressions. Copyright (c) A.R.J. All rights reserved. */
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
  startDate: "2020-01-01", ...extra });
const state = (habits, checkins = {}) =>
  Core.normalizeState({ habits, checkins, goals: [], dailyNotes: {} });
const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to));

/* Real save()/handleStorageEvent()/flushPendingExternal()/cachedStats()
   from app.js over a fake store with a manually fired debounce timer. */
function runApp(store) {
  const toasts = [];
  let renders = 0;
  let timerCb = null;
  const sandbox = {
    console, Core,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = v; },
      removeItem: (k) => { delete store[k]; }
    },
    setTimeout: (cb) => { timerCb = cb; return 1; },
    clearTimeout: () => { timerCb = null; },
    toast: (msg) => toasts.push(msg),
    render: () => { renders++; },
    scheduleNativeReminders() {}, checkReminders() {}, renderReminderBar() {}
  };
  vm.createContext(sandbox);
  vm.runInContext(
    'const STORE_KEY = "habitforge.v1"; const CORRUPT_KEY = "habitforge.corrupt-backup";' +
    'const REMINDER_KEY = "habitforge.reminders";' +
    "let storageError = false, recoveredCorrupt = false, corruptRaw = null, corruptPreserved = true;" +
    "let corruptNewerVersion = false, newerVersionBlocked = false;" +
    "let state = null, lastSynced = '', statsCache = new Map(), saveTimer = null;" +
    "let pendingExternal = null, modalStack = [], detailHabitId = null, fired = {};" +
    slice("function isNewerVersionRaw", "let state = load();") +
    slice("function cachedStats", "let saveTimer = null;") +
    slice("function save(", "/* ---------- DOM helpers") +
    slice("function flushPendingExternal", '\n  window.addEventListener("storage"') +
    ";this.__api = {" +
    " setState(s) { state = s; lastSynced = JSON.stringify(s); }," +
    " getState: () => state, save, handle: handleStorageEvent," +
    " flush: flushPendingExternal, cachedStats," +
    " setPending(p) { pendingExternal = p; }, getPending: () => pendingExternal," +
    " setModal(m) { modalStack = m; }," +
    " seedCache(k, v) { statsCache.set(k, v); }," +
    " flags: () => ({ recoveredCorrupt, corruptPreserved, corruptNewerVersion," +
    "   newerVersionBlocked, storageError }) };",
    sandbox);
  return { api: sandbox.__api, toasts, renders: () => renders,
    fireTimer: () => { const cb = timerCb; timerCb = null; return cb && cb(); } };
}
const newerRaw = () => JSON.stringify({ version: Core.VERSION + 1,
  habits: [habit("future")], checkins: {}, goals: [], dailyNotes: {},
  futureField: { keep: true } });

test("M2 newer-version write in another tab blocks this tab's save", () => {
  const local = state([habit("a")]);
  const newer = newerRaw();
  // The newer tab already wrote the store; its storage event arrives here.
  const store = { "habitforge.v1": newer };
  const { api, toasts, fireTimer } = runApp(store);
  api.setState(local);
  api.handle({ key: "habitforge.v1",
    oldValue: Core.serializeState(local), newValue: newer });
  assert.deepEqual({ ...api.flags() }, { recoveredCorrupt: true, corruptPreserved: true,
    corruptNewerVersion: true, newerVersionBlocked: true, storageError: false },
    "cross-tab newer data enters the same blocked state as a newer-version load");
  assert.equal(store["habitforge.corrupt-backup"], newer, "recovery copy kept");
  assert.match(toasts.at(-1), /newer HabitForge version/);
  assert.match(toasts.at(-1), /Saving in this tab is paused/);

  // Neither an immediate edit-save nor a debounced flush may overwrite it.
  assert.equal(api.save(true), false, "immediate save refused");
  assert.equal(store["habitforge.v1"], newer, "newer original byte-for-byte intact");
  api.save();
  assert.equal(fireTimer(), false, "debounced save refused");
  assert.equal(store["habitforge.v1"], newer, "newer fields not stripped by this tab");

  // Readable data back in the store (newer tab dismissed/updated) unblocks;
  // the recovery copy stays until explicitly dismissed.
  const readable = state([habit("a")],
    { a: { "2026-01-02": { status: "done", value: 1, updatedAt: 2 } } });
  store["habitforge.v1"] = Core.serializeState(readable);
  api.handle({ key: "habitforge.v1", oldValue: newer,
    newValue: Core.serializeState(readable) });
  assert.equal(api.flags().newerVersionBlocked, false, "readable store unblocks");
  assert.equal(api.getState().checkins.a["2026-01-02"].status, "done",
    "readable external state adopted");
  assert.equal(store["habitforge.corrupt-backup"], newer, "recovery copy retained");
  assert.equal(api.save(true), true, "saving resumes");
});

test("M2 newer event under a modal drops the held older change; removal unblocks", () => {
  const local = state([habit("a")]);
  const newer = newerRaw();
  const store = { "habitforge.v1": newer };
  const { api, renders } = runApp(store);
  api.setState(local);
  api.setModal([{}]);
  api.setPending({ external: state([habit("held")]), baseline: JSON.stringify(local) });
  const before = renders();
  api.handle({ key: "habitforge.v1",
    oldValue: Core.serializeState(local), newValue: newer });
  assert.equal(api.flags().newerVersionBlocked, true);
  assert.equal(api.getPending(), null,
    "held older change superseded by the newer write is dropped, not flushed");
  assert.equal(renders(), before, "no re-render under the open modal");
  api.setModal([]);
  api.flush();
  assert.equal(store["habitforge.v1"], newer, "flush cannot overwrite the newer data");

  // Another tab removes the store key: nothing newer left to protect.
  delete store["habitforge.v1"];
  api.handle({ key: "habitforge.v1", oldValue: newer, newValue: null });
  assert.equal(api.flags().newerVersionBlocked, false, "removal unblocks");
  assert.equal(store["habitforge.corrupt-backup"], newer, "recovery copy retained");
  assert.equal(api.save(true), true, "saving resumes after removal");

  // Neighbor: genuinely damaged external data does not block saving.
  const damaged = runApp({ "habitforge.v1": "{damaged" });
  damaged.api.setState(state([habit("a")]));
  damaged.api.handle({ key: "habitforge.v1", oldValue: null, newValue: "{damaged" });
  assert.equal(damaged.api.flags().newerVersionBlocked, false);
  assert.match(damaged.toasts.at(-1), /could not be read/);
  assert.equal(damaged.api.save(true), true, "damaged external data keeps old behavior");
});

test("statsCache is cleared when save() merges a held other-tab change", () => {
  const today = Core.todayKey();
  const local = state([habit("a")]);
  const external = state([habit("a")],
    { a: { [today]: { status: "done", value: 1, updatedAt: 2 } } });
  const store = { "habitforge.v1": Core.serializeState(local) };
  const { api, fireTimer } = runApp(store);
  api.setState(local);
  api.setPending({ external, baseline: JSON.stringify(local) });
  api.save(); // debounced: entry clear happens now, merge lands in write()
  // A render between the entry clear and the debounced write repopulates
  // the cache from pre-merge state.
  const stale = { totalDone: 0, stale: true };
  api.seedCache("a|" + today, stale);
  assert.equal(fireTimer(), true, "debounced merged save writes");
  assert.equal(Core.deserializeState(store["habitforge.v1"]).checkins.a[today].status,
    "done", "merged check-in persisted");
  const stats = api.cachedStats(api.getState().habits[0]);
  assert.notEqual(stats, stale, "stale pre-merge stats not served after the merge");
  assert.equal(stats.totalDone, 1, "stats reflect the merged check-in");
});
