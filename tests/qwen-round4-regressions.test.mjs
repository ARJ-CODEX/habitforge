/* Qwen round-4 regressions. Copyright (c) A.R.J. All rights reserved. */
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

test("B1 compact done value 1 survives reload and still meets target 1", () => {
  const state = Core.normalizeState({
    habits: [{ id: "h1", name: "One", type: "count", schedule: "daily", target: 1, startDate: "2026-01-01" }],
    checkins: { h1: {
      "2026-01-02": { status: "done", value: 1, note: "", updatedAt: 0 },
      "2026-01-03": { status: "done", value: 0, note: "", updatedAt: 0 },
      "2026-01-04": { status: "rest", value: 0, note: "", updatedAt: 0 }
    } }
  });
  const compact = JSON.parse(Core.serializeState(state)).checkins.h1;
  assert.deepEqual(compact[0].length, 2, "default done value is omitted in compact row");
  const reloaded = Core.deserializeState(Core.serializeState(state));
  assert.equal(reloaded.checkins.h1["2026-01-02"].value, 1);
  assert.equal(Core.isDone(reloaded.habits[0], reloaded.checkins.h1["2026-01-02"]), true);
  assert.equal(reloaded.checkins.h1["2026-01-03"].value, 0, "explicit zero is not resurrected");
  assert.equal(Core.isDone(reloaded.habits[0], reloaded.checkins.h1["2026-01-03"]), false);
  assert.equal(reloaded.checkins.h1["2026-01-04"].value, 0);
});

test("B2 weekly grace forgives graceDays missed weeks, current and best", () => {
  const mk = (graceDays) => Core.normalizeState({
    habits: [{ id: "w1", name: "Weekly", type: "binary", schedule: "weekly",
      weeklyTarget: 1, graceDays, startDate: "2025-12-29" }]
  }).habits[0];
  const done = (keys) => Object.fromEntries(keys.map((k) => [k, { status: "done", value: 1 }]));
  // Current week (2026-02-09) met, three missed weeks, then two met weeks.
  const days = done(["2026-01-05", "2026-01-12", "2026-02-09"]);
  const info = Core.streakInfo(mk(3), days, "2026-02-11", 1);
  assert.equal(info.current, 3, "3 grace weeks bridge to the older completed weeks");
  assert.equal(info.graceUsed, 3);
  assert.equal(Core.streakInfo(mk(1), days, "2026-02-11", 1).current, 1,
    "1 grace week cannot bridge three missed weeks");
  // Best streak applies the same grace: met, 2 missed, met, 2 missed, met.
  const bestDays = done(["2025-12-29", "2026-01-19", "2026-02-09"]);
  assert.equal(Core.streakInfo(mk(2), bestDays, "2026-02-11", 1).best, 3);
  assert.equal(Core.streakInfo(mk(1), bestDays, "2026-02-11", 1).best, 1);
});

test("history: Day Editor refreshes in place, one entry per open", async () => {
  class El {
    constructor(tag, attrs = {}, children = []) {
      this.tag = tag; this.attrs = attrs; this.children = []; this.parent = null;
      this.listeners = {};
      this.append(...[].concat(children).flat());
    }
    append(...kids) {
      for (const kid of kids) {
        if (kid && typeof kid === "object") { kid.parent = this; this.children.push(kid); }
      }
    }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    querySelector() { return null; }
    replaceWith(next) {
      const i = this.parent.children.indexOf(this);
      this.parent.children[i] = next; next.parent = this.parent;
    }
    remove() {
      if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    }
    focus() {}
  }
  const modalRoot = new El("div");
  let pushes = 0, backs = 0;
  const sandbox = {
    console, setTimeout,
    document: { activeElement: null },
    history: { pushState() { pushes++; }, back() { backs++; } },
    view: "calendar", modalStack: [],
    h: (tag, attrs, ...children) => new El(tag, attrs, children),
    btn: (label, cls, onclick) => new El("button", { class: cls, onclick }, [label]),
    $: () => modalRoot,
    goBack() { sandbox.history.back(); },
    confirmAction() {},
    state: { habits: [{ id: "h1", archived: false }], dailyNotes: {} },
    Core: { isScheduled: () => true, todayKey: () => "2026-02-11" },
    habitCard: () => new El("button", { class: "check-btn" }, ["Done"]),
    openDailyNoteEditor() {}
  };
  const modalCode = app.slice(app.indexOf("function openModal"), app.indexOf("function confirmAction"));
  const dayCode = app.slice(app.indexOf("function dayEditorBody"),
    app.indexOf("/* ---------- Reminders:"));
  vm.createContext(sandbox);
  vm.runInContext(modalCode + dayCode + "\n;this.__openDayEditor = openDayEditor;", sandbox);

  sandbox.__openDayEditor("2026-02-11");
  assert.equal(pushes, 1, "opening pushes one history entry");
  assert.equal(sandbox.modalStack.length, 1);
  const entry = sandbox.modalStack[0];
  const firstBody = entry.body;
  const button = { closest: (sel) => (sel === "button" ? {} : null) };
  for (let i = 0; i < 5; i++) {
    for (const fn of entry.back.listeners.click) fn({ target: button });
    await new Promise((r) => setTimeout(r, 80));
  }
  assert.equal(pushes, 1, "five operations add no history entries");
  assert.equal(backs, 0, "refresh never calls history.back");
  assert.equal(sandbox.modalStack.length, 1, "same modal stays open");
  assert.notEqual(entry.body, firstBody, "body was refreshed in place");
  assert.equal(modalRoot.children.length, 1);
});
