/* Qwen round-3 regressions. Copyright (c) A.R.J. All rights reserved. */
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
const habit = (id, name) => ({ id, name, type: "binary", schedule: "daily", startDate: "2026-01-01" });

test("B1 undo restores deleted habit but keeps interim edits", () => {
  const snap = Core.normalizeState({
    habits: [habit("h1", "One"), habit("h2", "Two")],
    checkins: { h1: { "2026-12-19": { status: "done", value: 1, updatedAt: 1000 } } },
    goals: [{ id: "g1", title: "G", habitId: "h1", metric: "total", target: 5 }]
  });
  // Destructive action: h1 + its checkins + linked goal deleted.
  const after = Core.normalizeState({ habits: [habit("h2", "Two")], checkins: {}, goals: [] });
  // Interim edits while the Undo toast is visible: check in h2, add h3,
  // write a daily note.
  const cur = Core.normalizeState({
    habits: [habit("h2", "Two"), habit("h3", "Three")],
    checkins: { h2: { "2026-12-20": { status: "done", value: 1, updatedAt: 2000 } } },
    goals: [], dailyNotes: { "2026-12-20": "interim" }
  });
  const undone = Core.undoSnapshot(snap, after, cur);
  assert.deepEqual(undone.habits.map((h) => h.id).sort(), ["h1", "h2", "h3"]);
  assert.equal(undone.checkins.h1["2026-12-19"].status, "done", "deleted history back");
  assert.equal(undone.checkins.h2["2026-12-20"].status, "done", "interim check-in kept");
  assert.equal(undone.goals.length, 1, "linked goal back");
  assert.equal(undone.dailyNotes["2026-12-20"], "interim");
  // No interim edits: exact snapshot restore.
  const plain = Core.undoSnapshot(snap, after, after);
  assert.deepEqual(plain.habits.map((h) => h.id).sort(), ["h1", "h2"]);
  assert.match(app, /Core\.undoSnapshot\(snapshot, after, state\)/);
});

test("B2 same-day newer check-in wins merge after export round-trip", () => {
  const morning = Date.UTC(2026, 11, 20, 8, 0, 0);
  const evening = Date.UTC(2026, 11, 20, 20, 0, 0);
  const mk = (value, updatedAt) => Core.normalizeState({
    habits: [habit("h1", "One")],
    checkins: { h1: { "2026-12-20": { status: "done", value, updatedAt } } }
  });
  // Imported backup carries the evening edit through compact serialization.
  const imported = Core.deserializeState(Core.serializeState(mk(9, evening)));
  assert.equal(imported.checkins.h1["2026-12-20"].updatedAt, evening, "second precision kept");
  const merged = Core.mergeStates(mk(1, morning), imported);
  assert.equal(merged.checkins.h1["2026-12-20"].value, 9, "newer same-day edit wins");
  // Legacy day-number rows still read.
  const legacy = Core.normalizeState({
    habits: [habit("h1", "One")],
    checkins: { h1: [[Math.floor(Date.UTC(2026, 11, 20) / 86400000), "d", 3, "", 20000]] }
  });
  assert.equal(legacy.checkins.h1["2026-12-20"].updatedAt, 20000 * 86400000);
});

test("M4 merge past 3650 check-ins reports droppedCheckins", () => {
  const days = (from, n) => {
    const out = {};
    for (let i = 0; i < n; i++)
      out[Core.addDays(from, i)] = { status: "done", value: 1, updatedAt: 1000 + i };
    return out;
  };
  const cur = Core.normalizeState({ habits: [habit("h1", "One")], checkins: { h1: days("2016-01-01", 3000) } });
  const imp = Core.normalizeState({ habits: [habit("h1", "One")], checkins: { h1: days("2024-06-01", 1000) } });
  const merged = Core.mergeStates(cur, imp);
  const kept = Object.keys(merged.checkins.h1).length;
  assert.equal(kept, Core.LIMITS.checkinsPerHabit);
  assert.ok(merged.mergeMeta.droppedCheckins > 0, "dropped oldest reported");
  assert.match(app, /droppedCheckins \|\| 0/, "toast includes dropped check-ins");
});

test("M1 suppressPop cannot leak; M7 linked goals deleted explicitly", () => {
  assert.match(app, /suppressPops\.splice\(i, 1\)/, "per-token expiry cannot eat a second suppression");
  assert.match(app, /goal\(s\) linked to this habit will be deleted too/);
  assert.match(app, /state\.goals = state\.goals\.filter\(\(g\) => g\.habitId !== habit\.id\)/);
  assert.doesNotMatch(app, /habitId === habit\.id \? \{ \.\.\.g, habitId: "" \}/,
    "no silent conversion to All habits");
});
