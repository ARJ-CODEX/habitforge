/* Qwen fresh3-review regressions: CSV daily-note truncation, Goals
   performance at the data caps, Android sync patch chain.
   Copyright (c) A.R.J. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Core = require("../core.js");
const root = new URL("..", import.meta.url).pathname;
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const empty = { habits: [], checkins: {}, dailyNotes: {}, goals: [], settings: {} };

test("B1: CSV daily note keeps the full 500 chars, check-in note 280", () => {
  const daily = "d".repeat(500);
  const csv = "habit,category,date,status,value,unit,note\n" +
    `Daily note,,2026-01-01,note,,,${daily}\n` +
    `Run,,2026-01-01,done,1,,${"n".repeat(400)}\n`;
  const parsed = Core.parseCsvImport(csv, empty, "2026-01-02");
  assert.equal(parsed.dailyNotes.get("2026-01-01"), daily);
  const run = [...parsed.byHabit.values()][0];
  assert.equal(run.entries.get("2026-01-01").note.length, Core.LIMITS.note);
  // Export -> import round-trip must not lose daily-note text.
  const state = Core.normalizeState({ ...empty, dailyNotes: { "2026-01-01": daily } });
  const again = Core.parseCsvImport(Core.exportCsv(state), empty, "2026-01-02");
  assert.equal(again.dailyNotes.get("2026-01-01"), daily);
  // Over-limit daily notes still cap at 500, by code point.
  const over = Core.parseCsvImport(
    "habit,date,status,note\nDaily note,2026-01-01,note," + "🔥".repeat(600),
    empty, "2026-01-02");
  assert.equal(Array.from(over.dailyNotes.get("2026-01-01")).length, 500);
});

test("M1: goal values equal full-stats values for every metric", () => {
  const today = "2026-06-15";
  const mk = (id, extra) => ({ id, name: id, type: "binary", schedule: "daily",
    startDate: "2026-05-01", anchorDate: "2026-05-01", category: "Health",
    target: 1, unit: "", weekdays: [1, 2, 3, 4, 5], weeklyTarget: 3,
    intervalDays: 2, graceDays: 1, reminderTimes: [], cue: "",
    cueAfterHabitId: "", sortOrder: 0, createdAt: 1, ...extra });
  const days = (pattern) => {
    const out = {};
    for (let i = 0; i < 46; i++) {
      const k = Core.addDays("2026-05-01", i);
      const c = pattern[i % pattern.length];
      if (c) out[k] = { status: c, value: 1, note: "", updatedAt: 0 };
    }
    return out;
  };
  const state = Core.normalizeState({ habits: [
      mk("daily"), mk("weekly", { schedule: "weekly" }),
      mk("interval", { schedule: "interval" }),
      mk("archived", { archived: true })],
    checkins: { daily: days(["done", "done", null, "rest", "done"]),
      weekly: days(["done", null, "done", null, null, "done", null]),
      interval: days(["done", null, "done", "skip"]),
      archived: days(["done"]) },
    dailyNotes: {}, goals: [], settings: { weekStartsOn: 1 } });
  for (const metric of ["streak", "total", "rate30"]) {
    for (const h of state.habits) {
      const st = Core.stats(h, state.checkins[h.id], today, 1);
      const expected = metric === "streak" ? st.streak.current
        : metric === "total" ? st.totalDone : st.rate30;
      const got = Core.goalProgress(
        { id: "g", title: "g", habitId: h.id, metric, target: 1 }, state, today);
      assert.equal(got.value, expected, `${h.id} ${metric}`);
    }
    // All-habits aggregate excludes the archived habit.
    const active = state.habits.filter((h) => !h.archived);
    const vals = active.map((h) => {
      const st = Core.stats(h, state.checkins[h.id], today, 1);
      return metric === "streak" ? st.streak.current
        : metric === "total" ? st.totalDone : st.rate30;
    });
    const expected = metric === "total" ? vals.reduce((a, b) => a + b, 0)
      : metric === "rate30" ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
      : Math.max(...vals);
    const got = Core.goalProgress(
      { id: "g", title: "g", habitId: "", metric, target: 1 }, state, today);
    assert.equal(got.value, expected, `all ${metric}`);
  }
});

test("M1: 100 all-habits goals at the caps render from one cache, fast", () => {
  const habits = [], checkins = {};
  for (let i = 0; i < Core.LIMITS.habits; i++) {
    const id = "h" + i;
    habits.push({ id, name: id, type: "binary", schedule: "daily", target: 1,
      startDate: "2016-01-01", anchorDate: "2016-01-01", graceDays: 0,
      weeklyTarget: 3, weekdays: [1], intervalDays: 2, archived: false });
    const days = {};
    let k = "2016-01-01";
    for (let d = 0; d < Core.LIMITS.checkinsPerHabit; d++) {
      days[k] = { status: "done", value: 1, note: "", updatedAt: 0 };
      k = Core.addDays(k, 1);
    }
    checkins[id] = days;
  }
  const goals = Array.from({ length: Core.LIMITS.goals }, (_, i) => ({
    id: "g" + i, title: "g" + i, habitId: "",
    metric: ["streak", "total", "rate30"][i % 3], target: 30 }));
  const state = { habits, goals, checkins, dailyNotes: {}, settings: {} };
  const cache = new Map();
  const started = Date.now();
  const values = goals.map((g) => Core.goalProgress(g, state, Core.addDays("2016-01-01", 3649), cache).value);
  const elapsed = Date.now() - started;
  // Was ~49 s (full stats per goal per habit); one cached aggregate per
  // metric must stay far below a frame-freezing render.
  assert.ok(elapsed < 5000, `goals took ${elapsed}ms`);
  assert.equal(cache.size, 3);
  assert.equal(values[1], 200 * 3650); // total completions
  assert.equal(values[2], 100); // rate30
  assert.ok(values[0] > 3000); // best current streak
  // The Goals view actually passes a shared cache.
  assert.match(read("app.js"), /goalProgress\(goal, state, undefined, goalCache\)/);
});

test("M2: npm run sync chains stage, add, sync, and the offline patch", () => {
  const pkg = JSON.parse(read("mobile/package.json"));
  assert.equal(pkg.scripts.sync, "node scripts/sync-android.mjs");
  const chain = read("mobile/scripts/sync-android.mjs");
  const order = ["run('stage web code'", "runCap('cap add android", "runCap('cap sync android'", "run('patch Android project'"]
    .map((s) => chain.indexOf(s));
  assert.ok(order.every((i) => i >= 0), "every chain step present");
  assert.deepEqual([...order].sort((a, b) => a - b), order, "steps in order");
  assert.match(chain, /existsSync\(join\(mobile, 'android'\)\)/,
    "fresh clone generates the Android project");
  // CI and the documented local build use the same chain.
  assert.match(read(".github/workflows/android.yml"), /run: npm run sync/);
  assert.match(read("README.md"), /npm run sync.*offline patch/);
});

test("M2: sync chain really patches a fresh Android project end to end", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "habitforge-sync-"));
  try {
    const mobile = path.join(tmp, "mobile");
    fs.mkdirSync(path.join(mobile, "scripts"), { recursive: true });
    fs.mkdirSync(path.join(mobile, "node_modules", ".bin"), { recursive: true });
    for (const f of ["sync-android.mjs", "stage-web.mjs", "patch-android.mjs"])
      fs.copyFileSync(path.join(root, "mobile/scripts", f), path.join(mobile, "scripts", f));
    fs.copyFileSync(path.join(root, "mobile/package.json"), path.join(mobile, "package.json"));
    // stage-web copies these from the repo root.
    for (const f of ["index.html", "style.css", "core.js", "guide.js", "app.js",
      "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png",
      "icon-maskable-512.png", "apple-touch-icon.png", "favicon.ico",
      "arj-home.webp", "arj-donate.webp"])
      fs.copyFileSync(path.join(root, f), path.join(tmp, f));
    // Stub Capacitor CLI: records calls; "add" generates a template
    // project with INTERNET + backup on, like the real template.
    const cap = path.join(mobile, "node_modules", ".bin", "cap");
    fs.writeFileSync(cap, `#!/usr/bin/env node
const fs = require("fs"), path = require("path");
fs.appendFileSync(path.join(__dirname, "..", "..", "cap-calls.log"),
  process.argv.slice(2).join(" ") + "\\n");
if (process.argv[2] === "add") {
  const main = path.join(__dirname, "..", "..", "android", "app", "src", "main");
  fs.mkdirSync(path.join(main, "java", "com", "arj", "habitforge"), { recursive: true });
  fs.writeFileSync(path.join(main, "AndroidManifest.xml"),
    '<manifest><uses-permission android:name="android.permission.INTERNET" />' +
    '<application android:allowBackup="true" android:usesCleartextTraffic="true">' +
    "</application></manifest>");
  fs.writeFileSync(path.join(main, "java", "com", "arj", "habitforge", "MainActivity.java"),
    "package com.arj.habitforge;\\npublic class MainActivity {}\\n");
  fs.writeFileSync(path.join(__dirname, "..", "..", "android", "app", "build.gradle"),
    'android { defaultConfig { versionCode 1 versionName "0.0.1" } }');
}
`);
    fs.chmodSync(cap, 0o755);
    const run = () => execFileSync(process.execPath,
      [path.join(mobile, "scripts", "sync-android.mjs")], { encoding: "utf8" });
    run();
    const manifest = fs.readFileSync(path.join(mobile,
      "android/app/src/main/AndroidManifest.xml"), "utf8");
    assert.ok(!manifest.includes("android.permission.INTERNET"), "INTERNET stripped");
    assert.match(manifest, /allowBackup="false"/);
    assert.match(manifest, /usesCleartextTraffic="false"/);
    assert.match(manifest, /HabitWidgetProvider/, "widget receiver installed");
    const gradle = fs.readFileSync(path.join(mobile, "android/app/build.gradle"), "utf8");
    const version = JSON.parse(read("mobile/package.json")).version;
    assert.match(gradle, new RegExp(`versionName "${version.replace(/\./g, "\\.")}"`));
    assert.equal(fs.readFileSync(path.join(mobile, "cap-calls.log"), "utf8"),
      "add android\nsync android\n");
    // Second run: project exists, so no re-add; patch stays idempotent.
    run();
    assert.equal(fs.readFileSync(path.join(mobile, "cap-calls.log"), "utf8"),
      "add android\nsync android\nsync android\n");
    const again = fs.readFileSync(path.join(mobile,
      "android/app/src/main/AndroidManifest.xml"), "utf8");
    assert.equal(again.match(/HabitWidgetProvider/g).length, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
