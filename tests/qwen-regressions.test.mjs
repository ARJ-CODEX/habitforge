/* Qwen DO NOT SEND regressions. Copyright (c) A.R.J. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Core = require("../core.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("undo toast is clickable; modal/day-editor/dirty/sample guards wired", () => {
  assert.match(read("style.css"), /#toast\.show\{[^}]*pointer-events:auto/);
  const app = read("app.js");
  assert.match(app, /modalStack\[modalStack\.length - 1\] !== entry\) return;/, "nested modal not closed by day-editor refresh");
  assert.match(app, /onCancel: \(\) => \{\s*\n\s*entry\.isDirty = wasDirty;/, "Keep editing restores dirty check");
  assert.match(app, /including archived habits/, "empty-state restore sample confirms");
  assert.match(app, /addListener\("backButton"/, "Android backButton wired");
  assert.match(app, /function flush\(\) \{ try \{ if \(saveTimer\) save\(true\); \}/, "exit flushes debounce");
  assert.match(app, /parseImport\(localStorage\.getItem\(PRE_IMPORT_KEY\),\s*\n?\s*\{ allowEmpty: true, keepFutureDailyNotes: true \}\)/);
});

test("windows asar paths and adaptive icon padding", () => {
  const main = read("desktop/main.js");
  assert.match(main, /function appRoot\(\)/);
  assert.match(main, /loadFile\(path\.join\(appRoot\(\), "index\.html"\)\)/);
  assert.doesNotMatch(main, /path\.join\(__dirname, "\.\.", "index\.html"\)/);
  const wf = read(".github/workflows/android.yml");
  assert.match(wf, /cp icon-maskable-512\.png "\$d\/ic_launcher\.png"/);
  assert.match(wf, /cp icon-adaptive-foreground-512\.png "\$d\/ic_launcher_foreground\.png"/);
});

test("empty pre-import snapshot restores; user empty backup still rejected", () => {
  const empty = Core.normalizeState({ habits: [], goals: [], checkins: {}, dailyNotes: {} });
  const text = JSON.stringify(Core.exportState(empty));
  assert.throws(() => Core.parseImport(text), /No valid habits/);
  assert.equal(Core.parseImport(text, { allowEmpty: true }).habits.length, 0);
});

test("dropped old checkins are reported in importMeta", () => {
  const days = {};
  for (let i = 0; i < 3655; i++) days[Core.addDays("2010-01-01", i)] = { status: "done", value: 1 };
  const imported = Core.parseImport(JSON.stringify({
    habits: [{ id: "a", name: "A", startDate: "2010-01-01" }], checkins: { a: days }
  }));
  assert.equal(Object.keys(imported.checkins.a).length, 3650);
  assert.equal(imported.importMeta.droppedCheckins, 5);
});

test("csv formula guard covers leading space/newline", () => {
  const state = Core.normalizeState({
    habits: [{ id: "a", name: " =2+2", category: "\n@SUM(A1)", startDate: "2026-01-01" }],
    checkins: { a: { "2026-01-01": { status: "done", value: 1, note: " +cmd" } } }
  });
  const csv = Core.exportCsv(state);
  assert.ok(csv.includes("\"'=2+2\""), csv); // name trimmed, then formula-guarded
  assert.ok(csv.includes("\"'+cmd\""), csv);
});

test("weekStartsOn is consistent for weekly streak/progress/summary", () => {
  // Sunday-start: Sun 2026-01-04 + Sat 2026-01-10 are one week (target 2 met);
  // Monday-start splits them across weeks.
  const habit = Core.normalizeState({ habits: [{ id: "w", name: "W", schedule: "weekly",
    weeklyTarget: 2, startDate: "2026-01-04" }] }).habits[0];
  const days = { "2026-01-04": { status: "done", value: 1 },
                 "2026-01-10": { status: "done", value: 1 } };
  assert.equal(Core.weekProgress(habit, days, "2026-01-10", 0).met, true);
  assert.equal(Core.weekProgress(habit, days, "2026-01-10", 1).met, false);
  assert.equal(Core.streakInfo(habit, days, "2026-01-10", 0).weekProgress, 2);
  assert.equal(Core.streakInfo(habit, days, "2026-01-10", 1).weekProgress, 1);
  const sunDays = { "2026-01-04": { status: "done", value: 1 },
                    "2026-01-05": { status: "done", value: 1 } };
  const sunState = Core.normalizeState({ habits: [habit], checkins: { w: sunDays },
    settings: { weekStartsOn: 0 } });
  assert.equal(Core.todaySummary(sunState, "2026-01-09").counted, 0, "met weekly habit not counted due");
});
