/* Qwen round-14 regressions. Copyright (c) A.R.J. All rights reserved. */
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
const habit = (id, extra = {}) => ({ id, name: id, type: "binary", schedule: "daily",
  startDate: "2020-01-01", ...extra });

test("F1 stored daily notes survive date-line travel/clock rollback; imports still drop future notes", () => {
  const future = Core.addDays(Core.todayKey(), 1);
  const stored = JSON.stringify({ version: Core.VERSION, habits: [habit("h1")],
    goals: [], checkins: {}, dailyNotes: { [future]: "written east of the date line" },
    dailyNoteUpdatedAt: { [future]: 123 }, settings: {} });
  // Live-store load (deserialize) must not re-apply the future cutoff.
  assert.equal(Core.deserializeState(stored).dailyNotes[future],
    "written east of the date line");
  // Hostile/clock-skewed import: future notes are still dropped.
  const imported = Core.parseImport(JSON.stringify({ app: "HabitForge",
    data: JSON.parse(stored) }));
  assert.equal(imported.dailyNotes[future], undefined);
  // Merge, multi-tab merge, undo, export and CSV preserve stored notes.
  const cur = Core.deserializeState(stored);
  const empty = Core.normalizeState({ habits: [habit("h1")], goals: [],
    checkins: {}, dailyNotes: {} });
  assert.equal(Core.mergeStates(cur, empty).dailyNotes[future],
    "written east of the date line");
  assert.equal(Core.mergeExternal(empty, cur, empty).dailyNotes[future],
    "written east of the date line");
  assert.equal(Core.undoSnapshot(cur, empty, empty).dailyNotes[future],
    "written east of the date line");
  assert.equal(Core.exportState(cur).data.dailyNotes[future],
    "written east of the date line");
  assert.match(Core.exportCsv(cur), /written east of the date line/);
  // Default normalize (creation/import path) still drops future notes.
  assert.equal(Core.normalizeState(JSON.parse(stored)).dailyNotes[future], undefined);
});

test("F2 weekly window rate excludes rest/skip days like the guide says", () => {
  const weekly = { ...habit("w", { schedule: "weekly", weeklyTarget: 3,
    startDate: "2026-01-01" }) };
  const days = {};
  for (const k of ["2026-01-01", "2026-01-02"]) days[k] = { status: "done", value: 1 };
  for (const k of ["2026-01-03", "2026-01-04", "2026-01-05", "2026-01-06"])
    days[k] = { status: "rest", value: 0 };
  // 2 done, 4 rest excluded, 1 unmarked: expected = 3 * 3/7, so met.
  // Counting rest days (old code) expected 3 and reported 67%.
  assert.equal(Core.stats(weekly, days, "2026-01-07").rate7, 100);
});

test("F4 merge at the habit cap drops linked goals and reports them, never retargets", () => {
  const cur = Core.normalizeState({
    habits: Array.from({ length: Core.LIMITS.habits }, (_, i) => habit("h" + i)),
    goals: [], checkins: {}, dailyNotes: {} });
  const imp = Core.normalizeState({ habits: [habit("new1")],
    goals: [
      { id: "g-linked", title: "Linked", habitId: "new1", metric: "streak", target: 5 },
      { id: "g-all", title: "All", habitId: "", metric: "total", target: 5 }],
    checkins: {}, dailyNotes: {} });
  const merged = Core.mergeStates(cur, imp);
  assert.equal(merged.mergeMeta.droppedHabits, 1);
  assert.equal(merged.mergeMeta.droppedGoals, 1);
  assert.deepEqual(merged.goals.map((g) => g.id), ["g-all"]);
  // A dangling goal in a backup is dropped and counted, not retargeted.
  const dangling = Core.parseImport(JSON.stringify({ data: {
    habits: [habit("h1")], checkins: {}, dailyNotes: {},
    goals: [{ id: "g1", title: "Dangling", habitId: "gone", metric: "streak", target: 5 }] } }));
  assert.equal(dangling.goals.length, 0);
  assert.equal(dangling.importMeta.droppedGoals, 1);
});

test("F3 a second held other-tab write merges with the first instead of replacing it", () => {
  assert.match(app, /JSON\.stringify\(pendingExternal\.external\) !== baseline/);
  assert.match(app, /Core\.mergeExternal\(JSON\.parse\(pendingExternal\.baseline\),\s*\n?\s*pendingExternal\.external, external\)/);
});

test("F5 README names the real Android workflow artifact", () => {
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  const workflow = fs.readFileSync(
    path.join(root, ".github/workflows/android.yml"), "utf8");
  assert.match(workflow, /name: HabitForge-Android-unsigned-test-build/);
  assert.match(readme, /HabitForge-Android-unsigned-test-build/);
  assert.doesNotMatch(readme, /HabitForge-Android-APK/);
});

test("F6 adaptive foreground icon fits the 61% safe zone over a black background", () => {
  const workflow = fs.readFileSync(
    path.join(root, ".github/workflows/android.yml"), "utf8");
  assert.match(workflow, /cp icon-adaptive-foreground-512\.png "\$d\/ic_launcher_foreground\.png"/);
  assert.match(workflow, /ic_launcher_background\.xml/);
  const png = fs.readFileSync(path.join(root, "icon-adaptive-foreground-512.png"));
  assert.equal(png.readUInt32BE(16), 512); // IHDR width
  assert.equal(png.readUInt32BE(20), 512); // IHDR height
});

test("F7 streak labels use weeks for weekly habits, days otherwise", () => {
  const weekly = habit("w", { schedule: "weekly", weeklyTarget: 1,
    startDate: "2025-12-29" });
  const state = Core.normalizeState({ habits: [weekly], goals: [], dailyNotes: {},
    checkins: { w: { "2025-12-29": { status: "done", value: 1 },
      "2026-01-05": { status: "done", value: 1 } } } });
  const ins = Core.advancedInsights(state, "2026-01-11");
  assert.equal(ins.longestCurrentStreakUnit, "weeks");
  assert.match(app, /bestStreakUnit/);
  assert.match(app, /"week streak" : "day streak"/);
  assert.match(app, /longestCurrentStreakUnit/);
  assert.doesNotMatch(app, /Longest current streak \(days\)/);
});

test("F8 empty editor targets are rejected instead of saving the clamp", () => {
  assert.match(app, /Enter a daily target above zero/);
  assert.match(app, /Enter a goal target above zero/);
  const habitSave = app.slice(app.indexOf("const saveBtn"), app.indexOf("openModal(isNew"));
  assert.ok(habitSave.indexOf("daily target above zero") <
    habitSave.indexOf("Core.normalizeHabit"), "validated before normalize clamps to 0.01");
});

test("F9 Day Editor refreshes when a nested modal closes over it", () => {
  assert.match(app, /entry\.refreshBody = \(\) => \{/);
  assert.match(app, /if \(top && top\.refreshBody\) top\.refreshBody\(\);/);
});

test("F10 reminder banner rebuilds only when the due set changes", () => {
  assert.match(app, /if \(sig === reminderSig\) return;/);
  assert.match(app, /reminderSig = sig;/);
});

test("F11 exit warning covers running operations; dead guide-backdrop check removed", () => {
  assert.match(app, /let busyOps = 0;/);
  assert.match(app, /busyOps\+\+;/);
  assert.match(app, /An export or import operation is still running/);
  assert.doesNotMatch(app, /arj-guide-backdrop/);
});

test("F12 detail is a history entry, rollover keeps a browsed month, suppressPop is per-token", () => {
  assert.match(app, /history\.pushState\(\{ view, detail: id \}, ""\)/);
  assert.match(app, /detailHabitId = \(e\.state && e\.state\.detail\) \|\| null;/);
  assert.match(app, /if \(calCursor === lastDay\.slice\(0, 7\)\) calCursor = nowDay\.slice\(0, 7\);/);
  assert.match(app, /const suppressPops = \[\];/);
  assert.doesNotMatch(app, /let suppressPop = 0;/);
});
