/* HabitForge safety regressions: overflow, quota, multi-tab, corrupt,
   restore and reminder integrity. Copyright (c) A.R.J. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Core = require("../core.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("invalid records do not consume habit/goal/daily-note budgets", () => {
  const habits = [...Array(200)].map(() => ({ name: "" }));
  habits.push({ id: "real", name: "Real" });
  assert.deepEqual(Core.normalizeState({ habits }).habits.map((h) => h.id), ["real"]);
  const goals = [...Array(100)].map(() => ({ title: "" }));
  goals.push({ id: "g1", title: "Real goal" });
  assert.equal(Core.normalizeState({ habits: [{ id: "a", name: "A" }], goals }).goals.length, 1);
  const dailyNotes = { "2026-01-01": "kept" };
  for (let i = 0; i < 3650; i++) dailyNotes[Core.addDays("2026-01-02", i)] = "";
  assert.equal(Core.normalizeState({ habits: [{ id: "a", name: "A" }], dailyNotes }).dailyNotes["2026-01-01"], "kept");
});

test("import truncation is reported, newer data version rejected", () => {
  const big = JSON.stringify({ habits: Array.from({ length: 250 }, (_, i) => ({ id: "x" + i, name: "X" + i })) });
  const imported = Core.parseImport(big);
  assert.equal(imported.habits.length, 200);
  assert.equal(imported.importMeta.droppedHabits, 50);
  assert.ok(!JSON.stringify(imported).includes("importMeta"), "meta never serialized");
  assert.throws(() => Core.parseImport(JSON.stringify({ data: { version: 99, habits: [{ name: "x" }] } })), /newer HabitForge/);
});

test("merge overflow is reported instead of silently dropping habits", () => {
  const cur = Core.normalizeState({ habits: Array.from({ length: 200 }, (_, i) => ({ id: "h" + i, name: "H" + i })) });
  const imp = Core.normalizeState({ habits: [{ id: "new1", name: "New" }] });
  const merged = Core.mergeStates(cur, imp);
  assert.equal(merged.habits.length, 200);
  assert.equal(merged.mergeMeta.droppedHabits, 1);
});

test("reminder logic tolerates hostile fired state", () => {
  const state = Core.normalizeState({ habits: [{ id: "a", name: "A", reminderTime: "07:30", startDate: "2026-01-01" }] });
  const now = new Date(2026, 0, 5, 8, 0);
  for (const fired of ["x", 42, [], null, { a: "2026-01-05" }])
    assert.ok(Array.isArray(Core.remindersDue(state, now, fired)));
  assert.equal(Core.remindersDue(state, now, "x").length, 1);
});

test("service worker install tolerates a missing binary icon", async () => {
  const handlers = {};
  const added = [];
  const sandbox = {
    console, URL, Promise,
    caches: {
      open: async () => ({ add: async (a) => { if (a.endsWith(".png")) throw new Error("404"); added.push(a); }, put: async () => {} }),
      keys: async () => [], delete: async () => true, match: async () => undefined
    },
    fetch: async () => ({ ok: true, clone() { return this; } })
  };
  sandbox.self = {
    addEventListener: (name, fn) => { handlers[name] = fn; },
    skipWaiting: async () => { sandbox.skipped = true; },
    clients: { claim: async () => {} },
    location: { origin: "https://example.test" }
  };
  vm.createContext(sandbox);
  vm.runInContext(read("sw.js"), sandbox);
  let waited;
  handlers.install({ waitUntil: (p) => { waited = p; } });
  await waited;
  assert.equal(sandbox.skipped, true, "install completes despite missing icons");
  assert.ok(added.includes("index.html") && added.includes("app.js"));
});

test("app guards: multi-tab sync, corrupt overwrite pause, import rollback", () => {
  const app = read("app.js");
  assert.match(app, /addEventListener\("storage"/, "multi-tab listener");
  assert.match(app, /mergeExternal\(JSON\.parse\(baseline\), state, external\)/, "pending local definitions/settings three-way merged, not overwritten");
  assert.match(app, /corruptPreserved/, "corrupt original cannot be overwritten silently");
  assert.match(app, /Download damaged original/);
  assert.match(app, /import was rolled back/, "quota failure rolls import back");
  assert.match(app, /previousSnapshot/, "earlier undo snapshot restored on rollback");
  assert.match(app, /Habit limit reached/, "editor cannot exceed the habit cap");
  assert.match(app, /larger than the 20 MB import limit/, "oversized backup warning");
  const css = read("style.css");
  assert.match(css, /minmax\(min\(300px,100%\),1fr\)/, "grid cannot overflow narrow screens");
  assert.match(css, /\.card-head>div\{flex:1;min-width:0\}/, "long habit names wrap inside the card");
  assert.doesNotMatch(css, /left:-999px/, "skip link must not create horizontal overflow");
});

test("bfcache restore restarts timers; weekly native reminder skips met weeks", () => {
  const app = read("app.js");
  // pagehide cleanup clears both intervals; pageshow must restart them.
  assert.match(app, /addEventListener\("pageshow"/, "pageshow handler present");
  assert.match(app, /function startTimers\(\)/, "timers are restartable");
  assert.match(app, /reminderTimer = null/, "cleanup marks reminder timer stopped");
  assert.match(app, /midnightTimer = null/, "cleanup marks rollover timer stopped");
  // Native scheduling must suppress every remaining day of a met week,
  // matching in-app remindersDue, not only d === 0 (today).
  assert.doesNotMatch(app, /d === 0 && habit\.schedule === "weekly"/);
  assert.match(app, /weekProgress\(habit, state\.checkins\[habit\.id\] \|\| \{\}, key, state\.settings\.weekStartsOn\)\.met/);
  const state = Core.normalizeState({
    habits: [{ id: "w", name: "W", schedule: "weekly", weeklyTarget: 1, reminderTime: "07:00", startDate: "2026-01-05" }],
    checkins: { w: { "2026-01-05": { status: "done", value: 1 } } }
  });
  assert.equal(Core.weekProgress(state.habits[0], state.checkins.w, "2026-01-06").met, true,
    "Tuesday of a met week is met, so its native reminder is skipped");
  assert.equal(Core.weekProgress(state.habits[0], state.checkins.w, "2026-01-12").met, false,
    "next week is not met, so its reminder still schedules");
});
