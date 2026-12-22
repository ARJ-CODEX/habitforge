/* Qwen round-7 regressions. Copyright (c) A.R.J. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Core = require("../core.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to));

test("C5 imported grace 4-7 survives the habit editor instead of saving as 0", () => {
  // Browser <select> semantics: assigning a value with no matching option
  // leaves value === "", and Number("") === 0 — the original silent reset.
  const h = (tag, attrs = {}, children = []) => {
    const el = { tag, attrs, children: [].concat(children).flat(), _value: "" };
    Object.defineProperty(el, "value", {
      get() { return this._value; },
      set(v) {
        this._value = this.children.some((c) => c.attrs && c.attrs.value === v) ? v : "";
      }
    });
    return el;
  };
  const graceExpr = app.match(/const grace = (selectEl\([\s\S]*?\));\n    const cue/)[1];
  for (const imported of [0, 1, 3, 4, 5, 6, 7]) {
    const habit = Core.normalizeState({
      habits: [{ id: "h1", name: "X", type: "binary", schedule: "daily",
        startDate: "2026-01-01", graceDays: imported }],
      checkins: {}, goals: [], dailyNotes: {}
    }).habits[0];
    assert.equal(habit.graceDays, imported, "import keeps grace " + imported);
    const sandbox = { console, Core, h, draft: habit };
    vm.createContext(sandbox);
    vm.runInContext(slice("function selectEl", "function openHabitEditor") +
      `\n;this.__grace = ${graceExpr};`, sandbox);
    assert.equal(sandbox.__grace.children.length, Core.LIMITS.graceMax + 1,
      "editor offers every importable grace value");
    assert.equal(sandbox.__grace.value, String(imported),
      "editor selects imported grace " + imported);
    assert.equal(Number(sandbox.__grace.value), imported,
      "saving without touching grace keeps " + imported + ", not 0");
  }
});

test("C7 unknown check-in status is dropped, never fabricated as done", () => {
  const state = Core.normalizeState({
    habits: [{ id: "h1", name: "X", type: "binary", schedule: "daily", startDate: "2026-01-01" }],
    checkins: { h1: {
      "2026-01-02": { status: "bogus", value: 1 },
      "2026-01-03": { value: 1 },
      "2026-01-04": { status: "done", value: 1 },
      "2026-01-05": { status: "rest", value: 0 }
    } },
    goals: [], dailyNotes: {}
  });
  assert.deepEqual(Object.keys(state.checkins.h1), ["2026-01-04", "2026-01-05"],
    "only known statuses survive");
  // Compact rows with an unknown status code are dropped the same way,
  // and the import preview counts every dropped entry as skipped.
  const imported = Core.parseImport(JSON.stringify({
    app: "HabitForge", kind: "habitforge-backup", version: Core.VERSION,
    data: {
      habits: [{ id: "h1", name: "X", type: "binary", schedule: "daily", startDate: "2026-01-01" }],
      checkins: { h1: [[20456, "x", 1], [20457, "d", 1], [20458, "?", 1]] },
      goals: [], dailyNotes: {}
    }
  }));
  assert.equal(Object.keys(imported.checkins.h1).length, 1, "only the valid compact row is kept");
  assert.equal(Object.values(imported.checkins.h1)[0].status, "done");
  assert.equal(imported.importMeta.droppedCheckins, 2, "preview reports the skipped entries");
});

async function runCheckReminders(notifyImpl) {
  const calls = [], toasts = [];
  const today = Core.todayKey();
  const state = Core.normalizeState({
    habits: [{ id: "h1", name: "Read", type: "binary", schedule: "daily",
      startDate: Core.addDays(today, -7), reminderTime: "00:00", cue: "After dinner" }],
    checkins: {}, goals: [], dailyNotes: {},
    settings: { notifications: true }
  });
  const sandbox = {
    console, Core, state, fired: {},
    window: { habitForgeDesktop: { notify: async (t, b) => { calls.push([t, b]); return notifyImpl(); } } },
    persistFired() {}, renderReminderBar() {},
    toast: (m) => toasts.push(m),
    setTimeout, clearTimeout
  };
  vm.createContext(sandbox);
  vm.runInContext(slice("function checkReminders", "let nativeTimer") +
    "\n;this.__check = checkReminders;", sandbox);
  sandbox.__check();
  await new Promise((r) => setTimeout(r, 10));
  return { calls, toasts, fired: sandbox.fired };
}

test("C3 desktop reminder uses the Electron bridge, with toast fallback", async () => {
  const ok = await runCheckReminders(() => true);
  assert.deepEqual(ok.calls, [["HabitForge reminder", "Read is due — After dinner."]],
    "bridge notify is actually called");
  assert.deepEqual(ok.toasts, [], "no in-app toast when the OS toast showed");

  const refused = await runCheckReminders(() => false);
  assert.equal(refused.calls.length, 1);
  assert.deepEqual(refused.toasts, ["Read is due — After dinner."],
    "bridge refusal falls back to the in-app toast, not silence");
});

test("C3 preload bridge invokes the notify channel and main sets AppUserModelID", () => {
  let exposed = null;
  const invoked = [];
  const preloadSandbox = {
    console,
    require: (id) => {
      assert.equal(id, "electron");
      return {
        contextBridge: { exposeInMainWorld: (name, api) => { exposed = { name, api }; } },
        ipcRenderer: { invoke: (channel, payload) => { invoked.push([channel, payload]); return Promise.resolve(true); } }
      };
    }
  };
  vm.createContext(preloadSandbox);
  vm.runInContext(fs.readFileSync(path.join(root, "desktop/preload.js"), "utf8"), preloadSandbox);
  assert.equal(exposed.name, "habitForgeDesktop");
  exposed.api.notify("HabitForge reminder", "Read is due.");
  assert.equal(invoked.length, 1);
  assert.equal(invoked[0][0], "habitforge:notify");
  assert.equal(invoked[0][1].title, "HabitForge reminder");
  assert.equal(invoked[0][1].body, "Read is due.");

  const modelIds = [];
  class BrowserWindow {
    constructor() {
      this.webContents = {
        on() {}, setWindowOpenHandler() {},
        session: { setPermissionRequestHandler() {} },
        executeJavaScript: async () => true
      };
    }
    loadFile() {}
    on() {}
    isDestroyed() { return false; }
  }
  const electron = {
    app: {
      enableSandbox() {}, requestSingleInstanceLock: () => true, quit() {}, on() {},
      setAppUserModelId: (id) => modelIds.push(id),
      whenReady: () => ({ then: (fn) => fn() })
    },
    BrowserWindow,
    shell: { openExternal() {} },
    Menu: { setApplicationMenu() {} },
    Notification: class { static isSupported() { return true; } show() {} },
    ipcMain: { handle() {} }
  };
  const mainSandbox = {
    console, setTimeout, clearTimeout,
    process: { platform: "win32" },
    __dirname: path.join(root, "desktop"),
    require: (id) => (id === "electron" ? electron : require(id))
  };
  vm.createContext(mainSandbox);
  vm.runInContext(fs.readFileSync(path.join(root, "desktop/main.js"), "utf8"), mainSandbox);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "desktop/package.json"), "utf8"));
  assert.deepEqual(modelIds, [pkg.build.appId],
    "AppUserModelID set on Windows and matches the packaged appId");
  assert.ok(pathToFileURL(path.join(root, "index.html")).href.startsWith("file:"));
});

test("C9 midnight rollover under a modal re-renders the new day on close", () => {
  let day = "2026-01-01";
  let renders = 0;
  const el = (tag, attrs = {}, children = []) => ({
    tag, attrs, children: [].concat(children).flat(), removed: false,
    append(...kids) { this.children.push(...kids.flat()); },
    addEventListener() {}, setAttribute() {}, focus() {},
    querySelector: () => null,
    remove() { this.removed = true; }
  });
  const sandbox = {
    console,
    Core: { ...Core, todayKey: () => day },
    document: { activeElement: null },
    history: { pushState() {}, back() {} },
    $: () => el("div"),
    h: el,
    btn: (label, cls, fn, attrs = {}) => ({ ...el("button", attrs), label, click: fn }),
    state: { settings: { confirmDelete: true } },
    render: () => { renders++; },
    flushPendingExternal() {}, goBack() {},
    persistFired() {}, checkReminders() {},
    setTimeout: () => 0, clearTimeout() {}
  };
  vm.createContext(sandbox);
  vm.runInContext(
    "let view = 'today', modalStack = [], pendingDayRender = false, calCursor = '';\n" +
    slice("function openModal", "function field") +
    slice("let lastDay", "startTimers();") +
    "\n;this.__api = { openModal, closeModal, forceCloseModal, checkDayRollover," +
    " stack: () => modalStack.length };",
    sandbox);
  const api = sandbox.__api;

  // No modal: rollover renders immediately.
  day = "2026-01-02"; api.checkDayRollover();
  assert.equal(renders, 1, "rollover with no modal renders the new day");

  // Modal open at midnight: no render under it, render on last close.
  api.openModal("Edit habit", el("div"), [], () => false);
  api.openModal("Please confirm", el("p"), [], null);
  day = "2026-01-03"; api.checkDayRollover();
  assert.equal(renders, 1, "unsaved modal is not destroyed by rollover");
  api.closeModal();
  assert.equal(api.stack(), 1);
  assert.equal(renders, 1, "still stale while a modal remains open");
  api.closeModal();
  assert.equal(api.stack(), 0);
  assert.equal(renders, 2, "closing the last modal renders the new day");

  // Force-close path (save buttons) also flushes the pending render.
  api.openModal("Edit habit", el("div"), [], () => false);
  day = "2026-01-04"; api.checkDayRollover();
  assert.equal(renders, 2);
  api.forceCloseModal();
  assert.equal(renders, 3, "force close renders the new day");

  // No rollover, no extra render on close.
  api.openModal("Edit habit", el("div"), [], () => false);
  api.closeModal();
  assert.equal(renders, 3, "ordinary close does not re-render");
});
