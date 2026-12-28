/* Qwen round-2 regressions. Copyright (c) A.R.J. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import vm from "node:vm";
const require = createRequire(import.meta.url);
const Core = require("../core.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("C4 ancient startDate best-streak is bounded; year<1000 keys pad", () => {
  const habit = Core.normalizeState({ habits: [{ id: "h1", name: "Old", type: "binary", schedule: "daily", startDate: "0001-01-01" }] }).habits[0];
  const t0 = Date.now();
  const st = Core.stats(habit, {}, "2026-12-20", 1);
  assert.ok(Date.now() - t0 < 1000, "stats must not freeze on ancient startDate");
  assert.equal(st.streak.best, 0);
  const weekly = { ...habit, schedule: "weekly", weeklyTarget: 3 };
  assert.ok(Core.stats(weekly, {}, "2026-12-20", 1).streak.best >= 0);
  assert.equal(Core.addDays("0999-12-31", 1), "1000-01-01");
  assert.equal(Core.addDays("0001-01-02", -1), "0001-01-01");
  assert.match(Core.addDays("0500-06-15", 0), /^\d{4}-\d{2}-\d{2}$/);
});

test("I10 wrong-shape stored JSON throws for quarantine, valid round-trips", () => {
  for (const bad of ["123", '"x"', "null", "[]", '{"habits":"x"}', "{}"])
    assert.throws(() => Core.deserializeState(bad), undefined, bad);
  const ok = Core.deserializeState(Core.serializeState(Core.defaultState()));
  assert.ok(ok.habits.length > 0);
});

test("C1/C2/I1/I3/I8/I12 source guards", () => {
  const app = read("app.js");
  assert.match(app, /plugins\.Filesystem\.writeFile/, "native export writes via Filesystem");
  assert.match(app, /plugins\.Share\.share/, "native export shares the written file");
  assert.match(app, /Export was cancelled or could not be saved/, "honest export failure toast");
  assert.match(app, /if \(!\(await download\(`habitforge-backup-/, "no success toast when export fails");
  const mobile = JSON.parse(read("mobile/package.json"));
  assert.ok(mobile.dependencies["@capacitor/filesystem"] && mobile.dependencies["@capacitor/share"]);
  const wf = read(".github/workflows/android.yml");
  assert.match(wf, /run: npm run sync/, "workflow uses the sync chain");
  assert.match(read("mobile/scripts/sync-android.mjs"), /patch-android\.mjs/,
    "INTERNET patch wired in the sync chain");
  assert.match(wf, /sha256sum \*\.apk > SHA256SUMS/, "CI checksums generated");
  assert.match(wf, /unsigned-test-build/, "CI artifacts honestly named unsigned");
  assert.match(read("mobile/scripts/patch-android.mjs"), /android\\\.permission\\\.INTERNET/, "patch strips INTERNET");
  assert.match(app, /Sample habits removed\. Create your first habit\.", undoTo\(before/, "remove samples undoable");
  assert.match(app, /saving an empty field does not clear the check-in/, "empty value save does not delete");
  assert.match(app, /Check-in cleared\.", undoTo\(before/, "explicit 0 clear is undoable");
  assert.match(read("sw.js"), /habitforge-v16/, "SW cache bumped");
  assert.match(app, /!isNative\(\)/, "SW not registered in native shell");
});

test("Android share passes the file via files:[uri], not url text (behavioral)", async () => {
  const app = read("app.js");
  const start = app.indexOf("const isNative");
  const end = app.indexOf("async function exportBackup", start);
  assert.ok(start > 0 && end > start, "download block found");
  const shared = [];
  const window = { Capacitor: { isNativePlatform: () => true, Plugins: {
    Filesystem: { writeFile: async () => ({ uri: "file:///cache/export.json" }) },
    Share: { share: async (arg) => { shared.push(arg); } }
  } } };

  const sandbox = { window, toast: () => {}, h: () => ({}),
    document: { body: { append() {} } }, Blob, URL, setTimeout };
  vm.createContext(sandbox);
  vm.runInContext(app.slice(start, end) + "\n;this.__download = download;", sandbox);
  assert.equal(await sandbox.__download("backup.json", "{}", "application/json"), true);
  assert.equal(shared.length, 1);
  assert.deepEqual([...shared[0].files], ["file:///cache/export.json"]);
  assert.equal("url" in shared[0], false, "url would share the cache path as text");
  assert.match(shared[0].dialogTitle, /Save or share backup\.json/);
});
