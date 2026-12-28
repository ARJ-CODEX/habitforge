/* Qwen round-8 regressions. Copyright (c) A.R.J. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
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

test("F5 Android patch disables Auto Backup and writes extraction rules", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "habitforge-patch-"));
  try {
    fs.mkdirSync(path.join(tmp, "scripts"), { recursive: true });
    fs.copyFileSync(path.join(root, "mobile/scripts/patch-android.mjs"),
      path.join(tmp, "scripts/patch-android.mjs"));
    fs.copyFileSync(path.join(root, "mobile/package.json"), path.join(tmp, "package.json"));
    const main = path.join(tmp, "android/app/src/main");
    fs.mkdirSync(main, { recursive: true });
    fs.writeFileSync(path.join(main, "AndroidManifest.xml"),
      '<manifest><uses-permission android:name="android.permission.INTERNET"/>' +
      '<application android:allowBackup="true" android:label="HabitForge"></application></manifest>');
    // A generated Capacitor project always has MainActivity; the widget
    // patch registers its plugin there.
    const javaDir = path.join(main, "java/com/arj/habitforge");
    fs.mkdirSync(javaDir, { recursive: true });
    fs.writeFileSync(path.join(javaDir, "MainActivity.java"),
      "package com.arj.habitforge;\nimport com.getcapacitor.BridgeActivity;\n" +
      "public class MainActivity extends BridgeActivity {}\n");
    fs.writeFileSync(path.join(tmp, "android/app/build.gradle"),
      'versionCode 1\nversionName "0.0.1"\n');
    execFileSync(process.execPath, [path.join(tmp, "scripts/patch-android.mjs")], { encoding: "utf8" });
    const manifest = fs.readFileSync(path.join(main, "AndroidManifest.xml"), "utf8");
    assert.match(manifest, /android:allowBackup="false"/);
    assert.doesNotMatch(manifest, /allowBackup="true"|INTERNET/);
    assert.match(manifest, /dataExtractionRules="@xml\/data_extraction_rules"/);
    assert.match(manifest, /fullBackupContent="@xml\/backup_rules"/);
    for (const f of ["data_extraction_rules.xml", "backup_rules.xml"]) {
      const xml = fs.readFileSync(path.join(main, "res/xml", f), "utf8");
      assert.match(xml, /<exclude domain="sharedpref" path="\."\/>/, f + " excludes WebView storage");
    }
    // Idempotent: a second run must not duplicate attributes.
    execFileSync(process.execPath, [path.join(tmp, "scripts/patch-android.mjs")], { encoding: "utf8" });
    const again = fs.readFileSync(path.join(main, "AndroidManifest.xml"), "utf8");
    assert.equal(again.match(/allowBackup/g).length, 1);
    assert.equal(again.match(/dataExtractionRules/g).length, 1);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("F7 weekly paths ignore future and pre-start check-ins", () => {
  const h = state([habit("w", { schedule: "weekly", weeklyTarget: 2, startDate: "2026-12-16" })]).habits[0];
  const days = {
    "2026-12-15": { status: "done", value: 1 }, // before startDate (same week)
    "2026-12-16": { status: "done", value: 1 },
    "2026-12-20": { status: "done", value: 1 }  // future in current week
  };
  const wp = Core.weekProgress(h, days, "2026-12-17", 1);
  assert.equal(wp.done, 1, "only the real in-range completion counts");
  assert.equal(wp.met, false, "future/pre-start entries cannot meet the target");
  const st = Core.stats(h, days, "2026-12-17", 1);
  assert.equal(st.streak.current, 0, "weekly streak not inflated");
  assert.equal(st.totalDone, 1);
  // Hero last-7-days count carries the same pre-start guard.
  assert.match(app, /k >= x\.startDate && Core\.isDone\(x,/);
});

test("F3 three-way merge keeps deletions deleted on both sides", () => {
  const base = state([habit("a"), habit("b")],
    { a: { "2026-01-02": { status: "done", value: 1, updatedAt: 1 } } },
    { "2026-01-02": "note" });
  // Other tab deleted habit b + the note; this tab only checked in habit a.
  const external = state([habit("a")],
    { a: { "2026-01-02": { status: "done", value: 1, updatedAt: 1 } } }, {});
  const current = state([habit("a"), habit("b")],
    { a: { "2026-01-02": { status: "done", value: 1, updatedAt: 1 },
           "2026-01-03": { status: "done", value: 1, updatedAt: 2 } } },
    { "2026-01-02": "note" });
  const merged = Core.mergeExternal(base, current, external);
  assert.deepEqual(merged.habits.map((x) => x.id), ["a"], "external deletion not resurrected");
  assert.deepEqual(merged.dailyNotes, {}, "external note deletion kept");
  assert.ok(merged.checkins.a["2026-01-03"], "local check-in kept");
  // Mirror: this tab deleted b, other tab untouched b but added a check-in.
  const merged2 = Core.mergeExternal(base,
    state([habit("a")], { a: { "2026-01-02": { status: "done", value: 1, updatedAt: 1 } } }, { "2026-01-02": "note" }),
    state([habit("a"), habit("b")],
      { a: { "2026-01-02": { status: "done", value: 1, updatedAt: 1 },
             "2026-01-04": { status: "done", value: 1, updatedAt: 3 } } },
      { "2026-01-02": "note" }));
  assert.deepEqual(merged2.habits.map((x) => x.id), ["a"], "local deletion not resurrected");
  assert.ok(merged2.checkins.a["2026-01-04"], "external check-in kept");
  // Deleted on one side, edited on the other: the edit survives.
  const merged3 = Core.mergeExternal(base,
    state([habit("a")], {}, {}),
    state([habit("a"), habit("b", { name: "Renamed" })], {}, {}));
  assert.equal(merged3.habits.find((x) => x.id === "b").name, "Renamed");
});

test("F3 held external flushes before destructive confirm, import, and undo", () => {
  const confirm = app.slice(app.indexOf("function confirmAction"), app.indexOf("function field("));
  assert.match(confirm, /flushPendingExternal\(true\); action\(\); return;/,
    "no-confirm path flushes held external first");
  const btnSeg = confirm.slice(confirm.indexOf("forceCloseModal(false)"));
  assert.ok(btnSeg.indexOf("flushPendingExternal()") < btnSeg.indexOf("action();"),
    "confirm flushes held external before the destructive action");
  const apply = app.slice(app.indexOf("const apply = (mode)"), app.indexOf("openModal(\"Import backup"));
  assert.ok(apply.indexOf("flushPendingExternal(true)") < apply.indexOf("snapshotState()"),
    "import flushes held external before snapshot/replace");
  assert.match(app, /state = Core\.mergeExternal\(JSON\.parse\(baseline\), state, external\)/);
});

test("notification permission denied never reads as Notifications on", () => {
  const settings = app.slice(app.indexOf('settingRow("Notifications"'),
    app.indexOf('settingRow("Completion sound"'));
  assert.match(settings, /perm\.display === "denied"/);
  assert.ok(settings.indexOf('perm.display === "denied"') <
    settings.indexOf('"Notifications on.'), "denied handled before the on toast");
  assert.match(settings, /s\.notifications = false; save\(\); render\(\);\s*\n\s*toast\("Notifications are blocked/);
});
