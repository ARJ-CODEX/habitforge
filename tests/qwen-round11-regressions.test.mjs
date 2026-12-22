/* Qwen round-11 regressions. Copyright (c) A.R.J. All rights reserved. */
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
const state = (habits, checkins = {}, extra = {}) =>
  Core.normalizeState({ habits, checkins, goals: [], dailyNotes: {}, ...extra });
const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to));

test("crossed storage event merges against e.oldValue, not the advanced lastSynced", () => {
  // Shared S0. The other tab saves a check-in (storage S0 -> SB, event
  // queued). Before the event is delivered this tab saves a rename
  // (storage SB -> SA, lastSynced advances to SA). Adopting SB, or
  // merging with baseline SA, loses the rename; baseline e.oldValue
  // (S0, the state both writes diverged from) keeps both edits.
  const s0 = state([habit("a"), habit("b")]);
  const external = state([habit("a"), habit("b")],
    { a: { "2026-01-02": { status: "done", value: 1, updatedAt: 2 } } });
  const local = state([habit("a", { name: "Renamed locally" }), habit("b")]);
  const sandbox = {
    console, Core, STORE_KEY: "store", REMINDER_KEY: "reminders",
    state: JSON.parse(JSON.stringify(local)),
    modalStack: [], pendingExternal: null, saveTimer: null,
    lastSynced: JSON.stringify(local), // advanced by the local save
    statsCache: new Map(), detailHabitId: null, fired: {},
    newerVersionBlocked: false,
    clearTimeout() {}, save() { return true; }, render() {}, toast() {},
    checkReminders() {}, scheduleNativeReminders() {}, renderReminderBar() {}
  };
  vm.createContext(sandbox);
  vm.runInContext(slice("function flushPendingExternal", "\n  window.addEventListener(\"storage\"") +
    "\n;this.__handle = handleStorageEvent;", sandbox);
  sandbox.__handle({ key: "store",
    oldValue: Core.serializeState(s0), newValue: Core.serializeState(external) });
  assert.equal(sandbox.state.habits.find((x) => x.id === "a").name, "Renamed locally",
    "local save made after the other tab's write survives its queued event");
  assert.ok(sandbox.state.checkins.a["2026-01-02"], "other tab's check-in merged in");

  // Untouched tab (state still equals e.oldValue) adopts exactly,
  // including deletions.
  const idle = { ...sandbox, state: JSON.parse(JSON.stringify(s0)),
    lastSynced: JSON.stringify(s0) };
  vm.createContext(idle);
  vm.runInContext(slice("function flushPendingExternal", "\n  window.addEventListener(\"storage\"") +
    "\n;this.__handle = handleStorageEvent;", idle);
  idle.__handle({ key: "store", oldValue: Core.serializeState(s0),
    newValue: Core.serializeState(state([])) });
  assert.equal(idle.state.habits.length, 0, "deletion still propagates to an untouched tab");
});

test("Back then Discard/Keep editing keeps history entries balanced", () => {
  // Behavioral replay of closeModal with a counting history: every
  // modal push must be matched by exactly one back/popstate.
  const make = () => {
    const sandbox = {
      console, view: "today", modalStack: [], pendingDayRender: false,
      history: { pushes: 0, backs: 0,
        pushState() { this.pushes++; }, back() { this.backs++; } },
      goBack: () => sandbox.history.back(),
      flushPendingExternal() {}, render() {},
      confirmAction(message, action, always, labels) {
        // The real confirm modal pushes its own entry; its confirm
        // button force-closes it (one goBack) before running action.
        sandbox.history.pushState();
        sandbox.__confirm = () => { sandbox.history.back(); action(); };
        sandbox.__keep = () => { sandbox.history.back(); labels.onCancel(); };
      }
    };
    vm.createContext(sandbox);
    vm.runInContext(slice("function afterModalClosed", "  function forceCloseModal") +
      "\n;this.__close = closeModal;", sandbox);
    const entry = { back: { remove() {} }, isDirty: () => true,
      onCancel: null, previouslyFocused: null };
    sandbox.modalStack = [entry];
    sandbox.history.pushState(); // editor entry
    return sandbox;
  };

  // Back (popstate consumes the editor entry) -> Discard: confirm push
  // matched by its close; no extra back into the previous view.
  const discard = make();
  discard.__close(true);
  discard.__confirm();
  assert.equal(discard.modalStack.length, 0, "editor closed");
  assert.equal(discard.history.backs, discard.history.pushes - 1,
    "only the Back press itself is unmatched (it consumed the editor entry)");

  // Back -> Keep editing: editor stays open with a restored entry, so
  // the next Back closes it instead of leaving the view.
  const keep = make();
  keep.__close(true);
  keep.__keep();
  assert.equal(keep.modalStack.length, 1, "editor still open");
  // Pushes: editor, confirm, restored editor. Backs: confirm close.
  // Plus the initial Back press consumed the first editor entry, so
  // exactly one live entry remains for the open editor.
  assert.equal(keep.history.pushes, keep.history.backs + 2,
    "one live entry remains for the open editor");
  assert.equal(keep.modalStack[0].isDirty(), true, "dirty warning restored");

  // Button close (editor entry still live) -> Discard: both entries
  // consumed, nothing extra.
  const button = make();
  button.__close(false);
  button.__confirm();
  assert.equal(button.modalStack.length, 0);
  assert.equal(button.history.backs, button.history.pushes,
    "button-close discard consumes editor and confirm entries exactly");
});

test("import snapshot guard covers goal-only and daily-note-only data", () => {
  const apply = slice("const apply = (mode)", "openModal(\"Import backup");
  assert.match(apply, /state\.goals\.length \|\| Object\.keys\(state\.dailyNotes\)\.length/,
    "snapshot failure stops the import when only goals/daily notes would be lost");
  // The states the old guard missed really do carry data to lose.
  const goalOnly = state([], {}, { goals: [{ id: "g1", title: "Goal", habitId: "",
    metric: "streak", target: 7, createdAt: 1 }] });
  assert.equal(goalOnly.habits.length, 0);
  assert.equal(goalOnly.goals.length, 1, "goal-only state survives normalization");
  const noteOnly = state([], {}, { dailyNotes: { "2026-01-02": "note" } });
  assert.equal(Object.keys(noteOnly.dailyNotes).length, 1,
    "daily-note-only state survives normalization");
});
