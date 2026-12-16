/* HabitForge heavy-volume / hostile-input stress check. Copyright (c) A.R.J.
   Run: node tests/stress.mjs   (not part of the unit suite; prints timings) */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Core = require("../core.js");
const t = (label, fn) => {
  const start = Date.now();
  const out = fn();
  console.log(`${label}: ${Date.now() - start} ms${typeof out === "string" || typeof out === "number" ? " — " + out : ""}`);
  return out;
};
const assert = (cond, msg) => { if (!cond) { console.error("FAIL:", msg); process.exitCode = 1; } };

function build(nh, nd, noteEvery = 0) {
  const habits = Array.from({ length: nh }, (_, i) => ({
    id: "h" + i, name: "Habit " + i, type: i % 3 ? "binary" : "count",
    target: 10, unit: "times", startDate: "2016-01-01", graceDays: 1,
    schedule: ["daily", "weekdays", "weekly", "interval"][i % 4], weeklyTarget: 3
  }));
  const checkins = {};
  for (const h of habits) {
    checkins[h.id] = {};
    for (let d = 0; d < nd; d++)
      checkins[h.id][Core.addDays("2016-01-01", d)] = {
        status: d % 17 === 0 ? "rest" : "done", value: 10,
        note: noteEvery && d % noteEvery === 0 ? "note " + d : "", updatedAt: 1700000000000 + d
      };
  }
  return { habits, checkins };
}

for (const [nh, nd] of [[20, 1095], [50, 1825], [200, 3650]]) {
  console.log(`\n== ${nh} habits x ${nd} days (${nh * nd} check-ins) ==`);
  const raw = build(nh, nd, 30);
  let state; t("normalize", () => { state = Core.normalizeState(raw); return state.habits.length+" habits"; });
  t("stats all habits", () => {
    let sum = 0;
    for (const h of state.habits) sum += Core.stats(h, state.checkins[h.id], "2026-01-01").totalDone;
    return "totalDone=" + sum;
  });
  t("heatmap 52w all", () => { for (const h of state.habits) Core.heatmap(h, state.checkins[h.id], "2026-01-01", 52); });
  let stored; t("serialize (local storage)", () => { stored = Core.serializeState(state); return (stored.length/1048576).toFixed(2)+" MB"; });
  console.log(`stored size: ${(stored.length / 1048576).toFixed(2)} MB`);
  t("deserialize", () => Core.deserializeState(stored).habits.length + " habits");
  let backup; t("export backup", () => { backup = JSON.stringify(Core.exportState(state)); return (backup.length/1048576).toFixed(2)+" MB"; });
  console.log(`backup size: ${(backup.length / 1048576).toFixed(2)} MB, import limit ${(Core.LIMITS.importBytes / 1048576).toFixed(0)} MB`);
  assert(backup.length <= Core.LIMITS.importBytes, "own backup must be re-importable");
  t("re-import backup", () => Core.parseImport(backup).habits.length + " habits");
  t("merge backup into itself", () => Core.mergeStates(state, Core.parseImport(backup)).habits.length + " habits");
  t("CSV export", () => (Core.exportCsv(state).length / 1048576).toFixed(2) + " MB");
  t("advanced insights", () => JSON.stringify(Core.advancedInsights(state, "2026-01-01")).slice(0, 80));
  if (global.gc) global.gc();
  console.log(`heap: ${(process.memoryUsage().heapUsed / 1048576).toFixed(0)} MB`);
}

console.log("\n== hostile imports ==");
const hostile = [
  ["proto pollution", JSON.stringify({ habits: [{ id: "__proto__", name: "x" }], checkins: { "__proto__": { "2026-01-01": { status: "done" } } } })],
  ["deep nesting", JSON.stringify({ habits: [{ name: "x", evil: JSON.parse("[".repeat(200) + "]".repeat(200)) }] })],
  ["5000 habits", JSON.stringify({ habits: Array.from({ length: 5000 }, (_, i) => ({ name: "H" + i })) })],
  ["duplicate ids", JSON.stringify({ habits: Array.from({ length: 50 }, () => ({ id: "same", name: "Dup" })), checkins: { same: { "2026-01-01": { status: "done", value: 1 } } } })],
  ["compact hostile rows", JSON.stringify({ habits: [{ id: "a", name: "A" }], checkins: { a: [["2026-13-40", "d"], ["2026-01-01", "evil", 1e308, "x".repeat(5000)], "junk", [123]] } })],
  ["control/unicode names", JSON.stringify({ habits: [{ name: "\u0000\u0007" + "🔥".repeat(200) }] })],
  ["huge note", JSON.stringify({ habits: [{ id: "a", name: "A" }], dailyNotes: { "2026-01-01": "y".repeat(100000) } })],
  ["future version", JSON.stringify({ version: 99, data: { habits: [{ name: "x" }] } })],
  ["array root", "[1,2,3]"],
  ["null bytes", "\u0000\u0000"],
];
for (const [label, text] of hostile) {
  try {
    let s; t(label, () => { s = Core.parseImport(text); return s.habits.length+" habits"; });
    console.log(`  -> accepted, habits=${s.habits.length} firstId=${s.habits[0]?.id}`);
  } catch (e) { console.log(`  -> rejected: ${e.message}`); }
}
assert({}.polluted === undefined, "no prototype pollution");

console.log("\n== long session simulation ==");
t("10000 check-in writes + stats", () => {
  const state = Core.normalizeState(build(20, 365));
  for (let i = 0; i < 10000; i++) {
    const h = state.habits[i % 20];
    const key = Core.addDays("2026-01-01", -(i % 365));
    state.checkins[h.id][key] = { status: i % 5 ? "done" : "partial", value: i % 12, note: "", updatedAt: i };
    if (i % 500 === 0) Core.stats(h, state.checkins[h.id], "2026-01-01");
  }
  return "ok";
});
t("1000 serialize/deserialize cycles (small state)", () => {
  const s = Core.defaultState(new Date(2026, 11, 16, 12));
  for (let i = 0; i < 1000; i++) Core.deserializeState(Core.serializeState(s));
  return "ok";
});
console.log("\nStress done" + (process.exitCode ? " WITH FAILURES" : ""));
