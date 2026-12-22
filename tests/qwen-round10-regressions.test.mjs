/* Qwen round-10 regressions. Copyright (c) A.R.J. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Core = require("../core.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const habit = (id) => ({ id, name: id, type: "binary", schedule: "daily", startDate: "2026-01-01" });

test("native reminder scheduling failure is reported once, not silent", () => {
  const fn = app.slice(app.indexOf("function scheduleNativeReminders"),
    app.indexOf("let reminderTimer"));
  assert.doesNotMatch(fn, /catch \{ \/\* in-app banner remains the fallback \*\/ \}/);
  assert.match(fn, /nativeErrorWarned/);
  assert.match(fn, /exact-alarm permissions/);
  assert.match(fn, /nativeErrorWarned = false;/, "success re-arms the warning");
});

test("share cache copy is cleaned up and cancel message is honest", () => {
  const fn = app.slice(app.indexOf("async function download"),
    app.indexOf("async function exportBackup"));
  assert.match(fn, /deleteFile\(\{ path: cachePath, directory: "CACHE" \}\)/);
  assert.match(fn, /readdir\(\{ path: "exports", directory: "CACHE" \}\)/,
    "earlier cache copies removed at next export; just-shared copy stays for lazy receivers");
  assert.match(fn, /exports\/\$\{Date\.now\(\)\}-\$\{name\}/, "unique cache path per export");
  assert.doesNotMatch(fn, /No file was written/);
  assert.match(fn, /temporary copy was removed/);
});

test("downgrade guard: newer stored/backup data is refused, not stripped", () => {
  const newer = JSON.stringify({ version: Core.VERSION + 1, habits: [habit("h1")] });
  assert.throws(() => Core.deserializeState(newer), /newer HabitForge version/);
  assert.throws(() => Core.deserializeState(
    JSON.stringify({ version: String(Core.VERSION + 1), habits: [habit("h1")] })),
    /newer HabitForge version/, "string version cannot bypass");
  const ok = Core.deserializeState(JSON.stringify({ version: Core.VERSION, habits: [habit("h1")] }));
  assert.equal(ok.habits.length, 1, "current version still loads");
  assert.throws(() => Core.parseImport(JSON.stringify(
    { version: String(Core.VERSION + 1), data: { habits: [habit("h1")] } })),
    /newer HabitForge version/);
});

test("future daily notes are dropped and the editor refuses future days", () => {
  const future = Core.addDays(Core.todayKey(), 30);
  const s = Core.normalizeState({ habits: [habit("h1")], checkins: {}, goals: [],
    dailyNotes: { [future]: "from the future", "2026-01-01": "real" },
    dailyNoteUpdatedAt: { [future]: 99, "2026-01-01": 5 } });
  assert.equal(s.dailyNotes[future], undefined);
  assert.equal(s.dailyNoteUpdatedAt[future], undefined);
  assert.equal(s.dailyNotes["2026-01-01"], "real");
  assert.match(app, /if \(key > Core\.todayKey\(\)\) \{ toast\("Daily notes are for today and past days\."\)/);
});

test("daily note merge: newer edit wins, legacy tie keeps current", () => {
  const cur = Core.normalizeState({ habits: [habit("h1")], checkins: {}, goals: [],
    dailyNotes: { "2026-01-01": "current old", "2026-01-02": "current newer" },
    dailyNoteUpdatedAt: { "2026-01-01": 100, "2026-01-02": 300 } });
  const imp = Core.normalizeState({ habits: [habit("h1")], checkins: {}, goals: [],
    dailyNotes: { "2026-01-01": "imported newer", "2026-01-02": "imported older",
      "2026-01-03": "only imported" },
    dailyNoteUpdatedAt: { "2026-01-01": 200, "2026-01-02": 50, "2026-01-03": 10 } });
  const merged = Core.mergeStates(cur, imp);
  assert.equal(merged.dailyNotes["2026-01-01"], "imported newer");
  assert.equal(merged.dailyNoteUpdatedAt["2026-01-01"], 200);
  assert.equal(merged.dailyNotes["2026-01-02"], "current newer");
  assert.equal(merged.dailyNotes["2026-01-03"], "only imported");
  // Legacy backup without timestamps: current note still wins (old behavior).
  const legacy = Core.mergeStates(cur, Core.normalizeState({ habits: [habit("h1")],
    checkins: {}, goals: [], dailyNotes: { "2026-01-01": "legacy" } }));
  assert.equal(legacy.dailyNotes["2026-01-01"], "current old");
  // Editor stamps edits so future merges can tell which is newer.
  assert.match(app, /state\.dailyNoteUpdatedAt\[key\] = Date\.now\(\)/);
});
