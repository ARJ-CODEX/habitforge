/* Paid-feature batch3: widget, habit links, CSV import, multiple
   reminders + cue chaining, progress card. Copyright (c) A.R.J. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Core = require("../core.js");
const read = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");

const habit = (id, name, extra = {}) => ({
  id, name, type: "binary", schedule: "daily", weekdays: [1, 2, 3, 4, 5],
  category: "Health", target: 1, unit: "", weeklyTarget: 3, intervalDays: 2,
  graceDays: 1, cue: "", reminderTime: "", startDate: "2026-01-01",
  archived: false, createdAt: 1, sortOrder: 0, ...extra
});
const stateOf = (habits, checkins = {}, extra = {}) =>
  Core.normalizeState({ habits, checkins, goals: [], dailyNotes: {}, settings: {}, ...extra },
    { keepFutureDailyNotes: true });

test("multiple reminders normalize, sort, cap at 4, mirror first for old builds", () => {
  const s = stateOf([habit("a", "A", {
    reminderTime: "20:00",
    reminderTimes: ["20:00", "07:30", "12:00", "07:30", "23:00", "06:00", "bad", "25:00"]
  })]);
  assert.deepEqual(s.habits[0].reminderTimes, ["06:00", "07:30", "12:00", "20:00"]);
  assert.equal(s.habits[0].reminderTime, "06:00");
  const legacy = stateOf([habit("b", "B", { reminderTime: "09:15" })]);
  assert.deepEqual(legacy.habits[0].reminderTimes, ["09:15"]);
  // Round-trip through storage keeps every time.
  const back = Core.deserializeState(Core.serializeState(s));
  assert.deepEqual(back.habits[0].reminderTimes, s.habits[0].reminderTimes);
});

test("each reminder time fires once, snooze/dismiss are per occurrence", () => {
  const s = stateOf([habit("a", "A", { reminderTimes: ["07:00", "19:00"] })]);
  const morning = new Date(2026, 5, 15, 8, 0);
  const evening = new Date(2026, 5, 15, 20, 0);
  assert.deepEqual(Core.reminderOccurrencesDue(s, morning, {}).map((o) => o.time), ["07:00"]);
  assert.deepEqual(Core.reminderOccurrencesDue(s, evening, {}).map((o) => o.time),
    ["07:00", "19:00"]);
  const dismissedMorning = { "a@07:00": { date: "2026-06-15", dismissed: true } };
  assert.deepEqual(Core.reminderOccurrencesDue(s, evening, dismissedMorning).map((o) => o.time),
    ["19:00"], "dismissing the morning reminder keeps the evening one");
  const snoozed = { "a@19:00": { date: "2026-06-15", until: evening.getTime() + 3600000 } };
  assert.deepEqual(Core.reminderOccurrencesDue(s, evening, snoozed).map((o) => o.time), ["07:00"]);
  // Legacy fired entry (habit id only) still covers the first time after upgrade.
  assert.deepEqual(Core.reminderOccurrencesDue(s, evening,
    { a: { date: "2026-06-15", dismissed: true } }).map((o) => o.time), ["19:00"]);
  // Done habit: no occurrence at any time. remindersDue stays unique per habit.
  const done = stateOf([habit("a", "A", { reminderTimes: ["07:00", "19:00"] })],
    { a: { "2026-06-15": { status: "done", value: 1, note: "", updatedAt: 1 } } });
  assert.equal(Core.reminderOccurrencesDue(done, evening, {}).length, 0);
  assert.equal(Core.remindersDue(s, evening, {}).length, 1);
  // Hostile fired state tolerated.
  assert.equal(Core.reminderOccurrencesDue(s, evening, "junk").length, 2);
});

test("cue chaining prompts only after the cue habit is done, cycles broken", () => {
  const today = "2026-06-15";
  const mk = (checkins) => stateOf([
    habit("walk", "Walk"),
    habit("stretch", "Stretch", { cueAfterHabitId: "walk", sortOrder: 1 })
  ], checkins);
  assert.equal(Core.chainDue(mk({}), today).length, 0);
  const due = Core.chainDue(mk({ walk: { [today]: { status: "done", value: 1, note: "", updatedAt: 1 } } }), today);
  assert.equal(due.length, 1);
  assert.equal(due[0].habit.id, "stretch");
  assert.equal(due[0].after.id, "walk");
  const both = mk({
    walk: { [today]: { status: "done", value: 1, note: "", updatedAt: 1 } },
    stretch: { [today]: { status: "rest", value: 0, note: "", updatedAt: 1 } }
  });
  assert.equal(Core.chainDue(both, today).length, 0, "rest chained habit is not prompted");
  const cyclic = stateOf([
    habit("a", "A", { cueAfterHabitId: "b" }),
    habit("b", "B", { cueAfterHabitId: "a", sortOrder: 1 }),
    habit("c", "C", { cueAfterHabitId: "missing", sortOrder: 2 }),
    habit("d", "D", { cueAfterHabitId: "d", sortOrder: 3 })
  ]);
  const links = cyclic.habits.filter((h) => h.cueAfterHabitId);
  assert.equal(links.length, 1, "exactly one link of the cycle survives");
  assert.equal(cyclic.habits.find((h) => h.id === "c").cueAfterHabitId, "");
  assert.equal(cyclic.habits.find((h) => h.id === "d").cueAfterHabitId, "");
});

test("habit links: plain language, sample guard, weekly excluded, no causation claim", () => {
  const today = "2026-04-01";
  const checkins = { a: {}, b: {}, w: {} };
  for (let i = 1; i <= 60; i++) {
    const k = Core.addDays(today, -i);
    const aDone = i % 2 === 0;
    if (aDone) checkins.a[k] = { status: "done", value: 1, note: "", updatedAt: 1 };
    if (aDone || i % 10 === 1) checkins.b[k] = { status: "done", value: 1, note: "", updatedAt: 1 };
    checkins.w[k] = { status: "done", value: 1, note: "", updatedAt: 1 };
  }
  const s = stateOf([
    habit("a", "Morning walk"), habit("b", "Read", { sortOrder: 1 }),
    habit("w", "Swim", { schedule: "weekly", sortOrder: 2 })
  ], checkins);
  const result = Core.habitLinks(s, today);
  assert.equal(result.excludedWeekly, 1);
  assert.equal(result.links.length, 1);
  const link = result.links[0];
  assert.ok(link.rateWhenDone > link.rateWhenMissed + 40);
  assert.match(link.sentence, /of the time \(\d+ of \d+ days\)/);
  assert.match(link.sentence, /not proof/);
  assert.ok(!/causes you|makes you/.test(link.sentence.replace("not proof that one causes the other", "")));
  // Too little data: nothing reported.
  const small = stateOf([habit("a", "A"), habit("b", "B", { sortOrder: 1 })],
    { a: { "2026-03-31": { status: "done", value: 1, note: "", updatedAt: 1 } },
      b: { "2026-03-31": { status: "done", value: 1, note: "", updatedAt: 1 } } });
  assert.equal(Core.habitLinks(small, today).links.length, 0);
  // Rest days are not misses and do not create a fake link.
  const resty = { a: {}, b: {} };
  for (let i = 1; i <= 90; i++) {
    const k = Core.addDays(today, -i);
    resty.a[k] = { status: i % 2 ? "rest" : "done", value: i % 2 ? 0 : 1, note: "", updatedAt: 1 };
    resty.b[k] = { status: "done", value: 1, note: "", updatedAt: 1 };
  }
  assert.equal(Core.habitLinks(stateOf([habit("a", "A"), habit("b", "B", { sortOrder: 1 })], resty), today)
    .links.length, 0);
});

test("CSV import preview counts duplicates, conflicts, invalid rows", () => {
  const current = stateOf([habit("read", "Read 20 minutes", { type: "duration", target: 20, unit: "minutes" })],
    { read: {
      "2026-01-02": { status: "done", value: 20, note: "", updatedAt: 5 },
      "2026-01-03": { status: "done", value: 25, note: "", updatedAt: 5 }
    } }, { dailyNotes: { "2026-01-02": "Good day" } });
  const csv = [
    "habit,category,date,status,value,unit,note",
    '"Read 20 minutes",Learning,2026-01-02,done,20,minutes,',          // exact duplicate
    '"Read 20 minutes",Learning,2026-01-03,done,30,minutes,Longer',    // conflict vs current
    '"Read 20 minutes",Learning,2026-01-04,done,20,minutes,',          // new
    '"Read 20 minutes",Learning,2026-01-04,done,20,minutes,',          // duplicate in file
    '"Read 20 minutes",Learning,2026-01-05,done,20,minutes,',
    '"Read 20 minutes",Learning,2026-01-05,partial,10,minutes,',       // conflict in file
    'Walk,Fitness,2026-01-04,done,8000,steps,"Park, then river"',       // new habit, quoted comma
    'Walk,Fitness,not-a-date,done,8000,steps,',                          // invalid
    'Walk,Fitness,2999-01-01,done,8000,steps,',                          // future
    'Daily note,,2026-01-02,note,,,"Good day"',                          // note duplicate
    'Daily note,,2026-01-06,note,,,"New note"'
  ].join("\r\n");
  const parsed = Core.parseCsvImport(csv, current, "2026-06-15");
  const pv = parsed.preview;
  assert.equal(pv.duplicatesExisting, 1);
  assert.equal(pv.conflictsExisting, 1);
  assert.equal(pv.duplicatesInFile, 1, "one check-in repeated in file; note duplicate counted separately");
  assert.equal(pv.conflictsInFile, 1);
  assert.equal(pv.invalidCount, 2);
  assert.deepEqual(pv.newHabits, ["Walk"]);
  assert.deepEqual(pv.existingHabits, ["Read 20 minutes"]);
  assert.equal(pv.noteDuplicates, 1);

  const keep = Core.applyCsvImport(current, parsed, { conflict: "keep", now: 1000 });
  assert.equal(keep.state.checkins.read["2026-01-03"].value, 25, "keep-mine preserves current");
  assert.equal(keep.state.checkins.read["2026-01-05"].status, "partial", "last row wins in file");
  assert.equal(keep.created, 1);
  const walk = keep.state.habits.find((h) => h.name === "Walk");
  assert.equal(walk.type, "count");
  assert.equal(walk.target, 8000);
  assert.equal(walk.startDate, "2026-01-04");
  assert.equal(keep.state.dailyNotes["2026-01-06"], "New note");
  assert.ok(keep.skippedDuplicates >= 2 && keep.skippedConflicts >= 1);

  const wins = Core.applyCsvImport(current, parsed, { conflict: "csv", now: 1000 });
  assert.equal(wins.state.checkins.read["2026-01-03"].value, 30, "CSV-wins overwrites conflict");
  // Applying the same CSV twice never doubles anything.
  const again = Core.applyCsvImport(keep.state,
    Core.parseCsvImport(csv, keep.state, "2026-06-15"), { conflict: "keep", now: 2000 });
  assert.equal(again.applied, 0);
  assert.equal(again.created, 0);
});

test("CSV import: semicolons, decimal comma, aliases, formula-guard round-trip, hostile input", () => {
  const current = stateOf([]);
  const semi = "name;day;result;amount;unit\n=SUM(A1);2026-01-02;yes;1,5;hours\n";
  const parsed = Core.parseCsvImport(semi, current, "2026-06-15");
  assert.equal(parsed.preview.checkins, 1);
  const applied = Core.applyCsvImport(current, parsed, { now: 1 });
  assert.equal(applied.state.habits[0].name, "=SUM(A1)");
  assert.equal(Object.values(applied.state.checkins)[0]["2026-01-02"].value, 1.5);
  // Own export re-imports: guarded names and quoted notes survive.
  const original = stateOf([habit("x", "=SUM(A1)", { category: "Health" })],
    { x: { "2026-01-02": { status: "done", value: 1, note: 'a,"b"\nc', updatedAt: 1 } } },
    { dailyNotes: { "2026-01-02": "note text" } });
  const round = Core.parseCsvImport(Core.exportCsv(original), stateOf([]), "2026-06-15");
  assert.equal(round.preview.checkins, 1);
  assert.equal(round.preview.dailyNotes, 1);
  const restored = Core.applyCsvImport(stateOf([]), round, { now: 1 });
  assert.equal(restored.state.habits[0].name, "=SUM(A1)");
  assert.equal(Object.values(restored.state.checkins)[0]["2026-01-02"].note, 'a,"b" c',
    "quoted commas survive; the note newline normalizes to a space like every check-in note");
  // Hostile / broken files fail closed with a clear message.
  assert.throws(() => Core.parseCsvImport("", current), /empty/);
  assert.throws(() => Core.parseCsvImport("a,b\n1,2", current), /habit and date/);
  assert.throws(() => Core.parseCsvImport('habit,date\n"unclosed,2026-01-01', current), /unclosed/);
  assert.throws(() => Core.parseCsvImport("habit,date,status\nX,2026-01-01,bogus", current, "2026-06-15"),
    /No valid check-ins/);
  // Ambiguous existing names are refused per row, not guessed.
  const dup = stateOf([habit("a", "Read"), habit("b", "read", { sortOrder: 1 })]);
  assert.throws(() => Core.parseCsvImport("habit,date\nRead,2026-01-02", dup, "2026-06-15"),
    /more than one current habit/);
});

test("widget snapshot: due order, cap 4, rest/weekly states, summary", () => {
  const today = "2026-06-15"; // Monday
  const habits = [
    habit("done1", "Done one", { sortOrder: 0 }),
    habit("open1", "Open one", { sortOrder: 1 }),
    habit("rest1", "Rest one", { sortOrder: 2 }),
    habit("open2", "Open two", { sortOrder: 3 }),
    habit("open3", "Open three", { sortOrder: 4 }),
    habit("open4", "Open four", { sortOrder: 5 }),
    habit("arch", "Archived", { sortOrder: 6, archived: true })
  ];
  const s = stateOf(habits, {
    done1: { [today]: { status: "done", value: 1, note: "", updatedAt: 1 } },
    rest1: { [today]: { status: "rest", value: 0, note: "", updatedAt: 1 } }
  });
  const snap = Core.widgetSnapshot(s, today);
  assert.equal(snap.date, today);
  assert.equal(snap.due, 6);
  assert.equal(snap.done, 1);
  assert.equal(snap.habits.length, 4);
  assert.equal(snap.habits[0].id, "open1", "unfinished habits first");
  assert.ok(snap.habits.every((h) => h.id !== "arch"));
  assert.ok(snap.habits.filter((h) => h.checkable).length >= 3);
});

test("widget queue applies idempotently, never over rest/future/pre-start", () => {
  const today = "2026-06-15";
  const s = stateOf([
    habit("a", "A"), habit("b", "B", { sortOrder: 1 }),
    habit("c", "Count", { type: "count", target: 8, unit: "glasses", sortOrder: 2 })
  ], { b: { [today]: { status: "rest", value: 0, note: "ill", updatedAt: 1 } } });
  const pending = [
    { habitId: "a", date: today, queuedAt: 100 },
    { habitId: "a", date: today, queuedAt: 101 },
    { habitId: "b", date: today, queuedAt: 102 },
    { habitId: "c", date: today, queuedAt: 103 },
    { habitId: "a", date: "2999-01-01", queuedAt: 104 },
    { habitId: "ghost", date: today, queuedAt: 105 },
    { habitId: "a", date: "2020-01-01", queuedAt: 106 },
    "junk", null
  ];
  const result = Core.applyWidgetCheckins(s, pending, today);
  assert.equal(result.applied, 2);
  assert.equal(result.state.checkins.a[today].status, "done");
  assert.equal(result.state.checkins.c[today].value, 8, "count habit reaches its target");
  assert.equal(result.state.checkins.b[today].status, "rest", "rest day untouched");
  assert.equal(result.consumed.length, 7);
  const again = Core.applyWidgetCheckins(result.state, pending, today);
  assert.equal(again.applied, 0, "re-applying the same queue changes nothing");
});

test("progress card data: aggregates only, no notes leak", () => {
  const today = "2026-06-15";
  const s = stateOf([habit("a", "Read")],
    { a: { [today]: { status: "done", value: 1, note: "SECRET NOTE", updatedAt: 1 } } },
    { dailyNotes: { [today]: "SECRET DAILY" } });
  const data = Core.progressCardData(s, today);
  assert.equal(data.doneToday, 1);
  assert.ok(data.lines.length >= 3);
  assert.ok(!JSON.stringify(data).includes("SECRET"));
  const app = read("app.js");
  assert.match(app, /drawProgressCard/);
  assert.match(app, /canvas\.toBlob/);
  assert.match(app, /files: \[written\.uri\]/, "native share passes the PNG file");
  assert.match(app, /Sharing was cancelled/);
});

test("new features are free, version and docs agree, no author-credit text", () => {
  for (const id of ["homeWidget", "habitLinks", "progressCard", "reminders", "backupExport"]) {
    const feature = Core.FEATURES.find((f) => f.id === id);
    assert.ok(feature && feature.tier === "free", id + " is free");
    assert.equal(Core.hasFeature(stateOf([]), id), true);
  }
  for (const f of ["package.json", "mobile/package.json", "desktop/package.json"])
    assert.equal(JSON.parse(read(f)).version, "1.2.3", f);
  for (const f of ["README.md", "GUIDE.md", "guide.js", "app.js", "core.js", "index.html"]) {
    assert.ok(!/by A\.R\.J/i.test(read(f)), f + " has no author-credit text");
  }
  assert.match(read("app.js"), /HabitForge 1\.2\.3/);
  assert.match(read("CHANGELOG.md"), /## \[1\.2\.0\]/);
  assert.match(read("GUIDE.md"), /Home-screen widget/);
  assert.match(read("guide.js"), /Habit links/);
  assert.match(read("sw.js"), /habitforge-v16/);
  // A.R.J link icons still present in the menu.
  const index = read("index.html");
  assert.match(index, /arj-links/);
  assert.match(index, /arj-donate\.pages\.dev/);
  assert.match(index, /arj-apps\.pages\.dev/);
});

test("Android patch installs the widget idempotently on a generated project", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "habitforge-widget-"));
  try {
    const mobile = path.join(tmp, "mobile");
    const javaDir = path.join(mobile, "android/app/src/main/java/com/arj/habitforge");
    fs.mkdirSync(path.join(mobile, "scripts"), { recursive: true });
    fs.mkdirSync(javaDir, { recursive: true });
    fs.copyFileSync(new URL("../mobile/scripts/patch-android.mjs", import.meta.url),
      path.join(mobile, "scripts/patch-android.mjs"));
    fs.copyFileSync(new URL("../mobile/package.json", import.meta.url),
      path.join(mobile, "package.json"));
    fs.writeFileSync(path.join(mobile, "android/app/src/main/AndroidManifest.xml"),
      '<?xml version="1.0" encoding="utf-8"?>\n<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n' +
      '    <uses-permission android:name="android.permission.INTERNET" />\n' +
      '    <application android:allowBackup="true" android:label="HabitForge">\n' +
      '        <activity android:name=".MainActivity" android:exported="true" />\n' +
      '    </application>\n</manifest>\n');
    fs.writeFileSync(path.join(mobile, "android/app/build.gradle"),
      'android { defaultConfig { versionCode 1\n versionName "0.0.1" } }\n');
    fs.writeFileSync(path.join(javaDir, "MainActivity.java"),
      "package com.arj.habitforge;\n\nimport com.getcapacitor.BridgeActivity;\n\n" +
      "public class MainActivity extends BridgeActivity {}\n");
    const run = () => execFileSync("node", ["scripts/patch-android.mjs"],
      { cwd: mobile, encoding: "utf8" });
    run(); run(); // idempotent: second run must not duplicate anything
    const manifest = fs.readFileSync(
      path.join(mobile, "android/app/src/main/AndroidManifest.xml"), "utf8");
    assert.equal(manifest.match(/HabitWidgetProvider/g).length, 1);
    assert.ok(!manifest.includes("android.permission.INTERNET"));
    assert.match(manifest, /APPWIDGET_UPDATE/);
    assert.match(manifest, /@xml\/habit_widget_info/);
    const main = fs.readFileSync(path.join(javaDir, "MainActivity.java"), "utf8");
    assert.equal(main.match(/registerPlugin\(HabitWidgetPlugin\.class\)/g).length, 1);
    for (const f of ["HabitWidgetProvider.java", "HabitWidgetPlugin.java", "HabitWidgetStore.java"]) {
      const java = fs.readFileSync(path.join(javaDir, f), "utf8");
      assert.match(java, /^package com\.arj\.habitforge;/);
      const stripped = java.replace(/"(?:\\.|[^"\\])*"/g, '""');
      assert.equal(stripped.split("{").length, stripped.split("}").length, f + " braces balance");
    }
    const res = path.join(mobile, "android/app/src/main/res");
    for (const f of ["layout/habit_widget.xml", "xml/habit_widget_info.xml",
                     "drawable/habit_widget_bg.xml", "values/habit_widget_strings.xml"])
      assert.ok(fs.existsSync(path.join(res, f)), f + " generated");
    const provider = fs.readFileSync(path.join(javaDir, "HabitWidgetProvider.java"), "utf8");
    assert.match(provider, /FLAG_IMMUTABLE/);
    assert.match(provider, /todayKey\(\)/, "stale-day guard present");
    assert.match(provider, /togglePending/, "tap queues or cancels");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("app wiring: chain section, links card, CSV preview, widget queue, editor fields", () => {
  const app = read("app.js");
  assert.match(app, /Next in your chain/);
  assert.match(app, /Core\.habitLinks\(state\)/);
  assert.match(app, /openCsvImportPreview\(Core\.parseCsvImport/);
  assert.match(app, /keep mine on conflicts/);
  assert.match(app, /applyWidgetQueue\(\)/);
  assert.match(app, /Core\.applyWidgetCheckins/);
  assert.match(app, /reminderInputs = \[0, 1, 2, 3\]/);
  assert.match(app, /Chain after another habit/);
  assert.match(app, /reminderOccurrencesDue/);
  assert.ok(!/CSV is export-only/.test(app + read("GUIDE.md") + read("guide.js")));
});
