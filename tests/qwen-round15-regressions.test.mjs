/* Qwen round-15 confirmation regressions. Copyright (c) A.R.J. All rights reserved. */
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
const stateWith = (entry) => Core.normalizeState({
  habits: [habit("h1")], goals: [], dailyNotes: {},
  checkins: entry ? { h1: { "2026-01-02": entry } } : {} });

test("F1 other-tab deletion of a millisecond-stamped check-in is not resurrected", () => {
  // setCheckin stamps Date.now() (ms); compact storage truncates to seconds.
  const local = stateWith({ status: "done", value: 1, note: "", updatedAt: 1700000000123 });
  const stored = Core.serializeState(local, true);
  // Baseline and external are rebuilt from storage, as in handleStorageEvent.
  const baseline = Core.deserializeState(stored);
  assert.equal(baseline.checkins.h1["2026-01-02"].updatedAt, 1700000000000,
    "storage round-trip truncates updatedAt to whole seconds");
  const external = Core.deserializeState(stored);
  delete external.checkins.h1["2026-01-02"]; // other tab deleted it
  const merged = Core.mergeExternal(baseline, local, external);
  assert.equal(merged.checkins.h1?.["2026-01-02"], undefined,
    "untouched local entry must not read as a local edit and resurrect");
  // Mirror: local deletion, external untouched at second precision.
  const merged2 = Core.mergeExternal(baseline, stateWith(null),
    Core.deserializeState(stored));
  assert.equal(merged2.checkins.h1?.["2026-01-02"], undefined,
    "local deletion stays deleted");
});

test("F1 a real same-second local edit still survives an external deletion", () => {
  const baseline = Core.deserializeState(Core.serializeState(
    stateWith({ status: "done", value: 1, note: "", updatedAt: 1700000000123 }), true));
  // Edited locally within the same second: value/note changed, stamp ms-only diff.
  const local = stateWith({ status: "partial", value: 0, note: "edited",
    updatedAt: 1700000000456 });
  const external = stateWith(null); // deleted in the other tab
  const merged = Core.mergeExternal(baseline, local, external);
  assert.equal(merged.checkins.h1["2026-01-02"].note, "edited",
    "edited-vs-deleted keeps the edit");
});

test("F1 both-edited tie-break compares at whole-second precision", () => {
  const baseline = stateWith({ status: "done", value: 1, note: "base",
    updatedAt: 1700000000000 });
  const local = stateWith({ status: "done", value: 1, note: "local",
    updatedAt: 1700000001900 });
  // External edit is in the same second as local: tie keeps local.
  const sameSecond = stateWith({ status: "done", value: 1, note: "external",
    updatedAt: 1700000001000 });
  assert.equal(Core.mergeExternal(baseline, local, sameSecond)
    .checkins.h1["2026-01-02"].note, "local");
  // External edit a whole second newer wins.
  const newer = stateWith({ status: "done", value: 1, note: "external",
    updatedAt: 1700000002000 });
  assert.equal(Core.mergeExternal(baseline, local, newer)
    .checkins.h1["2026-01-02"].note, "external");
});

test("F1 undo does not treat a storage-rebuilt entry as an interim edit", () => {
  const snapshot = stateWith({ status: "done", value: 1, note: "before",
    updatedAt: 1700000000000 });
  const post = stateWith({ status: "done", value: 1, note: "after",
    updatedAt: 1700000000123 });
  // Current state rebuilt from storage: same entry, second-truncated stamp.
  const current = Core.deserializeState(Core.serializeState(post, true));
  const undone = Core.undoSnapshot(snapshot, post, current);
  assert.equal(undone.checkins.h1["2026-01-02"].note, "before",
    "undo restores the snapshot instead of keeping the post-action entry");
});

test("F2 undo-last-import keeps future daily notes; foreign import still drops them", () => {
  const future = Core.addDays(Core.todayKey(), 1);
  const own = Core.normalizeState({ habits: [habit("h1")], goals: [],
    checkins: {}, dailyNotes: { [future]: "written east of the date line" },
    dailyNoteUpdatedAt: { [future]: 1700000000123 } },
    { keepFutureDailyNotes: true });
  // The pre-import snapshot is this device's own exportState output.
  const snapshotText = JSON.stringify(Core.exportState(own));
  const restored = Core.parseImport(snapshotText,
    { allowEmpty: true, keepFutureDailyNotes: true });
  assert.equal(restored.dailyNotes[future], "written east of the date line");
  // The same file as a foreign backup import still drops the future note.
  const imported = Core.parseImport(snapshotText);
  assert.equal(imported.dailyNotes[future], undefined);
  // app.js wires the flag only into the own-snapshot restore path.
  assert.match(app, /parseImport\(localStorage\.getItem\(PRE_IMPORT_KEY\),\s*\n?\s*\{ allowEmpty: true, keepFutureDailyNotes: true \}\)/);
  assert.doesNotMatch(app, /parseImport\(await f\.text\(\),[^)]*keepFutureDailyNotes/);
});

test("F3 lessons doc names the Capacitor shell, not a manual WebView shell", () => {
  const lessons = fs.readFileSync(path.join(root, "docs", "LESSONS_LEARNED.md"), "utf8");
  assert.doesNotMatch(lessons, /native-build|build-android-shells|manual WebView|ArjBridge/);
  assert.match(lessons, /Capacitor/);
  assert.match(lessons, /backButton/);
  // No other doc in this repo carries the stale claim.
  for (const f of ["README.md", "GUIDE.md", "CHANGELOG.md", "CONTRIBUTING.md",
      "docs/RESEARCH.md"])
    assert.doesNotMatch(fs.readFileSync(path.join(root, f), "utf8"),
      /native-build|build-android-shells|manual WebView shell/, f);
});
