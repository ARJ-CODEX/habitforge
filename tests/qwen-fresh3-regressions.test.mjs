/* Qwen fresh-review regressions: CSV spread RangeError, interval anchor,
   snooze re-notify, preview caps, widget size. Copyright (c) A.R.J. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Core = require("../core.js");
const read = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const empty = { habits: [], checkins: {}, dailyNotes: {}, goals: [], settings: {} };

test("D1: 200k-row CSV applies without RangeError, target is streaming min", () => {
  const rows = ["habit,date,status,value,unit"];
  for (let i = 0; i < 200000; i++)
    rows.push(`Run,2026-01-01,done,${(i % 50) + 2},km`);
  const parsed = Core.parseCsvImport(rows.join("\n"), empty, "2026-12-28");
  const result = Core.applyCsvImport(empty, parsed);
  assert.equal(result.state.habits[0].target, 2);
  assert.equal(result.state.habits[0].type, "count");
});

test("D2: CSV history before start does not shift interval anchor", () => {
  const st = Core.normalizeState({ habits: [{ id: "h1", name: "Gym", type: "binary",
    schedule: "interval", intervalDays: 3, startDate: "2026-01-10", category: "Health",
    target: 1, unit: "", weekdays: [], weeklyTarget: 3, graceDays: 1,
    reminderTimes: [], cue: "", cueAfterHabitId: "", sortOrder: 0, createdAt: 1 }],
    checkins: {}, dailyNotes: {}, goals: [], settings: {} }, { keepFutureDailyNotes: true });
  assert.equal(Core.isScheduled(st.habits[0], "2026-01-13"), true);
  const parsed = Core.parseCsvImport("habit,date,status\nGym,2026-01-08,done", st, "2026-12-28");
  const result = Core.applyCsvImport(st, parsed);
  const h = result.state.habits[0];
  assert.equal(h.startDate, "2026-01-08");
  assert.equal(h.anchorDate, "2026-01-10");
  assert.equal(Core.isScheduled(h, "2026-01-13"), true);
  assert.equal(Core.isScheduled(h, "2026-01-14"), false);
  // Anchor survives storage round-trip; legacy data anchors at startDate.
  const back = Core.deserializeState(Core.serializeState(result.state));
  assert.equal(back.habits[0].anchorDate, "2026-01-10");
  assert.equal(st.habits[0].anchorDate, "2026-01-10");
});

test("D3: snooze clears notified so expiry re-notifies once", () => {
  const app = read("app.js");
  assert.match(app, /until: Date\.now\(\) \+ 3600000, notified: false/);
  // Core: snoozed occurrence hidden until expiry, due again after.
  const s = Core.normalizeState({ habits: [{ id: "a", name: "A", type: "binary",
    schedule: "daily", startDate: "2026-06-01", category: "Health", target: 1,
    unit: "", weekdays: [1], weeklyTarget: 3, intervalDays: 2, graceDays: 1,
    reminderTimes: ["07:00"], cue: "", cueAfterHabitId: "", sortOrder: 0, createdAt: 1 }],
    checkins: {}, dailyNotes: {}, goals: [], settings: {} }, { keepFutureDailyNotes: true });
  const now = new Date(2026, 5, 15, 8, 0);
  const snoozed = { "a@07:00": { date: "2026-06-15", snoozes: 1, notified: false, until: now.getTime() + 3600000 } };
  assert.equal(Core.reminderOccurrencesDue(s, now, snoozed).length, 0);
  const expired = { "a@07:00": { ...snoozed["a@07:00"], until: now.getTime() - 1 } };
  assert.equal(Core.reminderOccurrencesDue(s, now, expired).length, 1);
});

test("D4: CSV preview warns about per-habit cap before apply", () => {
  const rows = ["habit,date,status,value,unit"];
  const d = new Date(Date.UTC(2015, 0, 1));
  for (let i = 0; i < 4000; i++) {
    rows.push(`Run,${d.toISOString().slice(0, 10)},done,5,km`);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  const parsed = Core.parseCsvImport(rows.join("\n"), empty, "2026-12-28");
  assert.equal(parsed.preview.checkinsOverCap, 350);
  assert.equal(parsed.preview.dailyNotesOverCap, 0);
  const result = Core.applyCsvImport(empty, parsed);
  assert.equal(result.droppedByCaps, 350);
  assert.match(read("app.js"), /checkinsOverCap/);
});

test("D4: widget declared size fits its four-row layout", () => {
  const patch = read("mobile/scripts/patch-android.mjs");
  assert.match(patch, /android:minHeight="320dp"/);
  assert.match(patch, /android:targetCellHeight="4"/);
});
