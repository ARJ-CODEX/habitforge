/* Own-backup size regression. Copyright (c) A.R.J. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Core = require("../core.js");

test("compact rows omit empty note; updatedAt and legacy rows round-trip", () => {
  const state = Core.normalizeState({
    habits: [{ id: "h1", name: "One", type: "count", schedule: "daily", target: 10, startDate: "2026-01-01" }],
    checkins: { h1: {
      "2026-01-02": { status: "done", value: 10, note: "", updatedAt: 1700000000000 },
      "2026-01-03": { status: "done", value: 10, note: "kept", updatedAt: 1700003600000 },
      "2026-01-04": { status: "rest", value: 0, note: "", updatedAt: 0 }
    } }
  });
  const rows = JSON.parse(Core.serializeState(state)).checkins.h1;
  assert.equal(rows[0].length, 4, "no empty-note placeholder before updatedAt");
  assert.equal(typeof rows[0][3], "number");
  assert.equal(rows[1][3], "kept");
  const back = Core.parseImport(JSON.stringify(Core.exportState(state)));
  assert.equal(back.checkins.h1["2026-01-02"].updatedAt, 1700000000000);
  assert.equal(back.checkins.h1["2026-01-02"].note, "");
  assert.equal(back.checkins.h1["2026-01-03"].note, "kept");
  assert.equal(back.checkins.h1["2026-01-03"].updatedAt, 1700003600000);
  // Legacy rows with "" note placeholder and fifth-field updatedAt import.
  const legacy = Core.parseImport(JSON.stringify({
    app: "HabitForge", kind: "habitforge-backup", version: 2,
    data: { habits: state.habits, checkins: { h1: [[20455, "d", 10, "", 1700000000]] } }
  }));
  const day = Object.keys(legacy.checkins.h1)[0];
  assert.equal(legacy.checkins.h1[day].updatedAt, 1700000000000);
  assert.equal(legacy.checkins.h1[day].note, "");
});

test("max-scale shaped backup stays under the import cap", () => {
  // Same shape as tests/stress.mjs at the cap (200 habits x 3650 days,
  // note every 30 days), built at quarter scale and projected x4 so the
  // unit suite stays fast; the stress script verifies the full scale.
  const habits = [], checkins = {};
  for (let i = 0; i < 50; i++) {
    const id = "h" + i;
    habits.push({ id, name: "Habit " + i, type: i % 3 ? "binary" : "count", target: 10,
      unit: "times", startDate: "2016-01-01", graceDays: 1,
      schedule: ["daily", "weekdays", "weekly", "interval"][i % 4], weeklyTarget: 3 });
    checkins[id] = {};
    for (let d = 0; d < 3650; d++)
      checkins[id][Core.addDays("2016-01-01", d)] = {
        status: d % 17 === 0 ? "rest" : "done", value: 10,
        note: d % 30 === 0 ? "note " + d : "", updatedAt: 1700000000000 + d };
  }
  const state = Core.normalizeState({ habits, checkins });
  const backup = JSON.stringify(Core.exportState(state));
  assert.ok(backup.length * 4 <= Core.LIMITS.importBytes,
    `projected max-scale backup ${(backup.length * 4 / 1048576).toFixed(2)} MB exceeds import cap`);
  assert.equal(Core.parseImport(backup).habits.length, 50, "own backup re-imports");
});
