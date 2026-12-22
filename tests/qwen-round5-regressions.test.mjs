/* Qwen round-5 regressions. Copyright (c) A.R.J. All rights reserved. */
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
const done = (keys) => Object.fromEntries(keys.map((k) => [k, { status: "done", value: 1 }]));
const mkHabit = (over = {}) => Core.normalizeState({
  habits: [{ id: "h1", name: "Habit", type: "binary", schedule: "daily",
    startDate: "2026-01-01", graceDays: 1, ...over }]
}).habits[0];

test("F1 grace bridges yesterday's miss while today is still pending", () => {
  const days = done(["2026-01-01", "2026-01-02", "2026-01-03"]);
  const info = Core.streakInfo(mkHabit(), days, "2026-01-05");
  assert.equal(info.current, 3, "older streak survives through the grace day");
  assert.equal(info.graceUsed, 1);
  assert.equal(info.atRisk, true, "today can still break it");
  // Two misses exceed one grace day: streak really is broken.
  assert.equal(Core.streakInfo(mkHabit(), days, "2026-01-06").current, 0);
  // Grace with no older completion invents nothing and reports no use.
  const none = Core.streakInfo(mkHabit(), {}, "2026-01-05");
  assert.equal(none.current, 0);
  assert.equal(none.graceUsed, 0);
  // Weekly analogue: current week pending, last week missed, older weeks met.
  const weekly = mkHabit({ schedule: "weekly", weeklyTarget: 1, startDate: "2025-12-29" });
  const w = Core.streakInfo(weekly, done(["2025-12-29", "2026-01-05"]), "2026-01-21", 1);
  assert.equal(w.current, 2);
  assert.equal(w.graceUsed, 1);
});

test("F2 every Discard-confirm dismissal restores isDirty", () => {
  class El {
    constructor(tag, attrs = {}, children = []) {
      this.tag = tag; this.attrs = attrs; this.children = []; this.parent = null;
      this.listeners = {};
      this.append(...[].concat(children).flat());
    }
    append(...kids) {
      for (const kid of kids)
        if (kid && typeof kid === "object") { kid.parent = this; this.children.push(kid); }
    }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    querySelector() { return null; }
    remove() {
      if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    }
    focus() {}
  }
  const modalRoot = new El("div");
  const sandbox = {
    console, setTimeout,
    document: { activeElement: null },
    history: { pushState() {}, back() {} },
    view: "today", modalStack: [], pendingDayRender: false, render() {},
    h: (tag, attrs, ...children) => new El(tag, attrs, children),
    btn: (label, cls, onclick) => new El("button", { class: cls, onclick }, [label]),
    $: () => modalRoot,
    goBack() {},
    flushPendingExternal() {},
    state: { settings: { confirmDelete: true } }
  };
  const code = app.slice(app.indexOf("function openModal"), app.indexOf("function field("));
  vm.createContext(sandbox);
  vm.runInContext(code + "\n;this.__openModal = openModal; this.__closeModal = closeModal;", sandbox);

  const footButtons = (entry) => {
    const modal = entry.back.children[0];
    const foot = modal.children[modal.children.length - 1];
    return foot.children;
  };
  const dismissals = [
    ["Escape", () => sandbox.__closeModal()],
    ["backdrop", (confirm) => confirm.back.listeners.pointerdown[0]({ target: confirm.back })],
    ["popstate", () => sandbox.__closeModal(true)],
    ["Keep editing button", (confirm) => footButtons(confirm)[0].attrs.onclick()]
  ];
  for (const [name, dismiss] of dismissals) {
    const entry = sandbox.__openModal("Edit", new El("div"), null, () => true);
    sandbox.__closeModal(); // dirty -> Discard confirm on top
    assert.equal(sandbox.modalStack.length, 2, name + ": confirm opened");
    assert.equal(entry.isDirty(), false, name + ": dirty check suspended under confirm");
    dismiss(sandbox.modalStack[1]);
    assert.equal(sandbox.modalStack.length, 1, name + ": confirm dismissed, form remains");
    assert.equal(entry.isDirty(), true, name + ": isDirty restored");
    // A later close warns again, and Discard really closes the form.
    sandbox.__closeModal();
    assert.equal(sandbox.modalStack.length, 2, name + ": warning shows again");
    footButtons(sandbox.modalStack[1])[1].attrs.onclick();
    assert.equal(sandbox.modalStack.length, 0, name + ": Discard closes the form");
  }
});

test("F5 native reminder cap takes nearest 60 across habits and warns", async () => {
  const scheduled = [];
  const toasts = [];
  const plugin = {
    getPending: async () => ({ notifications: [] }),
    cancel: async () => {},
    checkPermissions: async () => ({ display: "granted" }),
    schedule: async ({ notifications }) => scheduled.push(...notifications)
  };
  let timerFn = null;
  const habits = Array.from({ length: 10 }, (_, i) => ({
    id: "h" + i, name: "Habit " + i, archived: false,
    reminderTime: String(i).padStart(2, "0") + ":00", cue: "", schedule: "daily"
  }));
  const sandbox = {
    console, Date,
    setTimeout: (fn) => { timerFn = fn; return 1; },
    clearTimeout() {},
    window: { Capacitor: { Plugins: { LocalNotifications: plugin } } },
    state: { habits, checkins: {}, settings: { notifications: true, weekStartsOn: 1 } },
    Core: { ...Core, todayKey: () => "2027-01-01" },
    toast: (msg) => toasts.push(msg)
  };
  const code = app.slice(app.indexOf("function nativeNotifications"),
    app.indexOf("let reminderTimer"));
  vm.createContext(sandbox);
  vm.runInContext(code + "\n;this.__schedule = scheduleNativeReminders;", sandbox);
  sandbox.__schedule();
  await timerFn();
  assert.equal(scheduled.length, 60, "cap is 60");
  const times = scheduled.map((n) => n.schedule.at.getTime());
  assert.deepEqual(times, [...times].sort((a, b) => a - b), "nearest occurrences first");
  for (const habit of habits)
    assert.ok(scheduled.some((n) => n.body.startsWith(habit.name + " is due")),
      habit.name + " is not starved by list order");
  assert.equal(toasts.length, 1, "cap is not silent");
  assert.match(toasts[0], /nearest 60/);
  assert.match(toasts[0], /80 later reminders are not scheduled/);
});

test("F10 Electron navigation is whitelisted to the bundled page", () => {
  const handlers = {};
  const ipc = {};
  let win = null;
  class BrowserWindow {
    constructor() {
      win = this;
      this.webContents = {
        on: (name, fn) => { handlers[name] = fn; },
        setWindowOpenHandler() {},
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
      enableSandbox() {}, requestSingleInstanceLock: () => true, quit() {},
      setAppUserModelId() {},
      on() {}, whenReady: () => ({ then: (fn) => fn() })
    },
    BrowserWindow,
    shell: { openExternal() {} },
    Menu: { setApplicationMenu() {} },
    Notification: class { static isSupported() { return false; } },
    ipcMain: { handle: (name, fn) => { ipc[name] = fn; } }
  };
  const sandbox = {
    console, setTimeout, clearTimeout,
    process: { platform: "win32" },
    __dirname: path.join(root, "desktop"),
    require: (id) => (id === "electron" ? electron : require(id))
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, "desktop/main.js"), "utf8"), sandbox);
  const appUrl = pathToFileURL(path.join(root, "index.html")).href;
  const nav = (url, name = "will-navigate") => {
    let prevented = false;
    handlers[name]({ preventDefault: () => { prevented = true; } }, url);
    return prevented;
  };
  assert.equal(nav(appUrl), false, "bundled page allowed");
  assert.equal(nav(appUrl + "#main"), false, "fragment allowed");
  assert.equal(nav("file:///tmp/evil.html"), true, "dropped HTML refused");
  assert.equal(nav(pathToFileURL(path.join(root, "guide.js")).href), true, "other local file refused");
  assert.equal(nav(appUrl + "?x=1"), true, "query variant refused");
  assert.equal(nav("https://example.com/", "will-redirect"), true, "foreign redirect refused");
  const notify = ipc["habitforge:notify"];
  assert.equal(notify({ sender: win.webContents, senderFrame: { url: "file:///tmp/evil.html" } },
    { title: "x", body: "y" }), false, "IPC from a foreign frame refused");
});
