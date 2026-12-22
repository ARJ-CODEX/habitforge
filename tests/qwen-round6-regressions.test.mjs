/* Qwen round-6 regressions. Copyright (c) A.R.J. All rights reserved. */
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
const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to));
const stateWith = (habits, over = {}) => Core.normalizeState({
  habits, checkins: {}, goals: [], dailyNotes: {}, ...over
});
const habit = (id, name, over = {}) => ({
  id, name, type: "binary", schedule: "daily", startDate: "2026-01-01", ...over
});

test("F3 Undo last import always confirms before wiping post-import edits", () => {
  const preImport = stateWith([habit("old", "Before import")]);
  const current = stateWith([habit("new", "Edited after import")]);
  let confirm = null;
  const store = new Map([["pre", JSON.stringify(Core.exportState(preImport))]]);
  const sandbox = {
    console, Core, PRE_IMPORT_KEY: "pre",
    state: current,
    localStorage: {
      getItem: (k) => store.get(k) ?? null,
      removeItem: (k) => store.delete(k)
    },
    confirmAction: (message, action, always, labels) => {
      confirm = { message, action, always, labels };
    },
    snapshotState: () => JSON.parse(JSON.stringify(sandbox.state)),
    save: () => true, render() {}, toast() {}
  };
  vm.createContext(sandbox);
  vm.runInContext(slice("function undoLastImport", "\n  function renderSettings") +
    "\n;this.__undo = undoLastImport;", sandbox);
  sandbox.__undo();
  assert.ok(confirm, "confirmation is shown");
  assert.equal(confirm.always, true, "even if deletion confirmations are off");
  assert.match(confirm.message, /edits made since that import will be lost/);
  assert.equal(sandbox.state.habits[0].id, "new", "nothing changes before confirming");
  confirm.action();
  assert.equal(sandbox.state.habits[0].id, "old", "confirmed restore applies");
  assert.equal(store.has("pre"), false, "snapshot consumed only after restore");
});

test("F6 Day Editor quick-add builds on the live value on a fast second tap", () => {
  class El {
    constructor(tag, attrs = {}, children = []) {
      this.tag = tag; this.attrs = attrs; this.children = []; this.listeners = {};
      this.value = attrs.value || "";
      this.append(...[].concat(children).flat());
    }
    append(...kids) {
      for (const kid of kids) if (kid != null && kid !== false) this.children.push(kid);
    }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    setAttribute() {}
  }
  const counted = Core.normalizeState({
    habits: [habit("h1", "Steps", { type: "count", target: 10, unit: "steps" })]
  }).habits[0];
  const sandbox = {
    console, Core,
    state: stateWith([counted], {
      checkins: { h1: { "2026-01-02": { status: "partial", value: 1, note: "first" } } }
    }),
    h: (tag, attrs, ...children) => new El(tag, attrs, children),
    btn: (label, cls, onclick, attrs = {}) => new El("button", { class: cls, onclick, ...attrs }, [label]),
    cachedStats: () => ({ streak: { current: 0 } }),
    scheduleLabel: () => "Every day", targetLabel: () => "10 steps",
    checkinAllowed: () => true,
    setCheckin: (h, key, entry) => { sandbox.state.checkins[h.id][key] = entry; },
    toggleDone() {}, markRest() {}, openNoteEditor() {}, openHabitEditor() {},
    openDetail() {}, snapshotState: () => ({}), undoTo: () => () => {},
    toast() {}, render() {}
  };
  vm.createContext(sandbox);
  vm.runInContext(slice("function habitCard", "\n  /* ---------- Views") +
    "\n;this.__card = habitCard;", sandbox);
  const card = sandbox.__card(counted, "2026-01-02", true, { plainTitle: true });
  const find = (el, label) => {
    if (el.children && el.children[0] === label) return el;
    for (const child of el.children || [])
      if (child && typeof child === "object") {
        const found = find(child, label);
        if (found) return found;
      }
    return undefined;
  };
  const quickAdd = find(card, "+1 steps");
  assert.ok(quickAdd, "quick-add button rendered");
  quickAdd.attrs.onclick();
  assert.equal(sandbox.state.checkins.h1["2026-01-02"].value, 2);
  // A note saved between taps must survive, and the stale render-time
  // value (1) must not be reused before the Day Editor refresh lands.
  sandbox.state.checkins.h1["2026-01-02"].note = "updated";
  quickAdd.attrs.onclick();
  assert.equal(sandbox.state.checkins.h1["2026-01-02"].value, 3, "second tap adds again");
  assert.equal(sandbox.state.checkins.h1["2026-01-02"].note, "updated");
});

test("F11 CSV formula guard covers Unicode whitespace and invisible marks", () => {
  for (const prefix of ["\u00a0", "\u2003", "\u202f", "\u3000", "\u200b", "\u200f", "\u0085", "\ufeff"]) {
    const csv = Core.exportCsv(stateWith(
      [habit("h1", prefix + "=2+2", { category: prefix + "@SUM(1)" })],
      { checkins: { h1: { "2026-01-02": { status: "done", value: 1, note: prefix + "+2" } } } }));
    assert.ok(!csv.includes(`"${prefix}=`), JSON.stringify(prefix) + " formula not exposed: " + csv);
    assert.ok(csv.includes("'"), JSON.stringify(prefix) + " cell is quote-guarded: " + csv);
    assert.ok(!csv.includes(`"${prefix}+`), JSON.stringify(prefix) + " note formula not exposed: " + csv);
  }
});

test("F12 multi-tab change cannot wipe unsaved definitions or settings", () => {
  const local = stateWith([habit("h1", "Local definition")],
    { settings: { sound: true, weekStartsOn: 1 } });
  const external = stateWith(
    [habit("h1", "Other tab definition"), habit("h2", "Other tab habit")],
    { settings: { sound: false, weekStartsOn: 0 },
      checkins: { h2: { "2026-01-02": { status: "done", value: 1, updatedAt: 10 } } } });
  const makeSandbox = (over = {}) => {
    const sandbox = {
      console, Core, STORE_KEY: "store", REMINDER_KEY: "reminders",
      state: JSON.parse(JSON.stringify(local)),
      modalStack: [], pendingExternal: null, saveTimer: null, lastSynced: JSON.stringify(stateWith([habit("h1", "Original definition")],
        { settings: { sound: false, weekStartsOn: 0 } })),
      statsCache: new Map(), detailHabitId: null, fired: {},
      newerVersionBlocked: false,
      clearTimeout() {}, save: () => true, render() {}, toast() {},
      checkReminders() {}, scheduleNativeReminders() {}, renderReminderBar() {},
      ...over
    };
    vm.createContext(sandbox);
    vm.runInContext(slice("function flushPendingExternal", "\n  window.addEventListener(\"storage\"") +
      "\n;this.__handle = handleStorageEvent; this.__flush = flushPendingExternal;", sandbox);
    return sandbox;
  };
  const event = { key: "store", newValue: Core.serializeState(external) };

  // Editor modal open: external state is held, local work untouched.
  const editing = makeSandbox({ modalStack: [{}] });
  editing.__handle(event);
  assert.equal(editing.state.habits[0].name, "Local definition", "not replaced under the editor");
  assert.equal(editing.state.settings.sound, true);
  assert.ok(editing.pendingExternal, "external state held until the modal closes");
  // User saves the editor, then the held state merges around that save.
  editing.state.habits[0].name = "Saved local definition";
  editing.modalStack = [];
  editing.__flush();
  assert.equal(editing.state.habits.find((h) => h.id === "h1").name, "Saved local definition");
  assert.equal(editing.state.settings.sound, true, "local settings kept");
  assert.ok(editing.state.habits.some((h) => h.id === "h2"), "other tab's habit merged in");
  assert.ok(editing.state.checkins.h2, "other tab's check-in merged in");

  // Pending debounced settings save, no modal: local settings/definitions win.
  const pending = makeSandbox({ saveTimer: 123 });
  pending.__handle(event);
  assert.equal(pending.state.habits[0].name, "Local definition");
  assert.equal(pending.state.settings.sound, true);
  assert.ok(pending.state.habits.some((h) => h.id === "h2"));

  // Untouched tab with a modal open adopts the other tab exactly on close,
  // including deletions.
  const idle = makeSandbox({ modalStack: [{}], lastSynced: JSON.stringify(local) });
  idle.__handle({ key: "store", newValue: Core.serializeState(stateWith([])) });
  idle.modalStack = [];
  idle.__flush();
  assert.equal(idle.state.habits.length, 0, "deletion propagates when nothing was edited");
});
