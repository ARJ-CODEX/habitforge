import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Core = require("../core.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (n) => fs.readFileSync(path.join(root, n), "utf8");
const habit = (over = {}) => Core.normalizeHabit(
  { id: "h1", name: "Test", type: "binary", schedule: "daily", startDate: "2026-01-01", graceDays: 0, ...over }, new Set());
const done = (value = 1) => ({ status: "done", value, note: "", updatedAt: 0 });
const days = (entries) => Object.fromEntries(entries.map(([k, v]) => [k, v === "rest" ? { status: "rest", value: 0, note: "", updatedAt: 0 } : done(v)]));

test("civil date math is timezone/DST safe", () => {
  assert.equal(Core.addDays("2026-03-28", 1), "2026-03-29");
  assert.equal(Core.addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(Core.addDays("2024-02-28", 1), "2024-02-29");
  assert.equal(Core.diffDays("2026-01-10", "2026-01-01"), 9);
  assert.equal(Core.weekday("2026-12-16"), 3); // Wednesday
  assert.equal(Core.weekStartKey("2026-12-16", 1), "2026-12-14");
  assert.equal(Core.weekStartKey("2026-12-16", 0), "2026-12-13");
  assert.equal(Core.monthKeys(2026, 2).length, 28);
  assert.equal(Core.isDateKey("2026-02-30"), false);
  assert.equal(Core.isDateKey("2026-13-01"), false);
  assert.equal(Core.isDateKey("16-12-2026"), false);
  assert.match(Core.todayKey(new Date(2026, 0, 5, 23, 59)), /^2026-01-05$/);
});

test("default state is complete with sample history", () => {
  const s = Core.defaultState(new Date(2026, 11, 16, 12));
  assert.equal(s.habits.length, 3);
  assert.equal(s.goals.length, 1);
  assert.ok(Object.keys(s.checkins.h_read).length >= 10);
  const summary = Core.todaySummary(s, "2026-12-16");
  assert.ok(summary.due >= 1);
});

test("hostile stored state is normalized and capped", () => {
  const s = Core.normalizeState({
    habits: [
      { id: "x", name: "<script>alert(1)</script>", type: "evil", schedule: "evil", graceDays: 999, target: -5, reminderTime: "99:99", startDate: "bogus" },
      ...Array.from({ length: 500 }, (_, i) => ({ id: "same", name: `H${i}` })),
      null, "junk", { name: "" }
    ],
    checkins: {
      x: { "2026-01-01": { status: "evil", value: "lots", note: "n".repeat(999) },
        "2026-01-02": { status: "done", value: 1, note: "n".repeat(999) },
        "bad-date": done(), "2026-02-30": done() },
      ghost: { "2026-01-01": done() }
    },
    goals: [{ title: "G", habitId: "ghost", metric: "evil", target: -1 }, { title: "" }],
    settings: { weekStartsOn: 5, notifications: "yes" }
  });
  assert.equal(s.habits.length, Core.LIMITS.habits);
  assert.equal(new Set(s.habits.map((h) => h.id)).size, s.habits.length);
  assert.equal(s.habits[0].type, "binary");
  assert.equal(s.habits[0].graceDays, Core.LIMITS.graceMax);
  assert.equal(s.habits[0].reminderTime, "");
  assert.equal(s.checkins.ghost, undefined);
  assert.deepEqual(Object.keys(s.checkins.x), ["2026-01-02"],
    "unknown status dropped, not fabricated as done");
  assert.equal(s.checkins.x["2026-01-02"].note.length, Core.LIMITS.note);
  assert.equal(s.goals.length, 1);
  assert.equal(s.goals[0].habitId, "");
  assert.equal(s.settings.weekStartsOn, 1);
  assert.equal(s.settings.notifications, false);
  assert.equal(Core.normalizeState(null).habits.length, 0);
  assert.equal(Core.normalizeState("junk").habits.length, 0);
  assert.equal(Core.normalizeState({ habits: "x" }).habits.length, 0);
});

test("schedules: daily, weekdays, interval, weekly", () => {
  assert.equal(Core.isScheduled(habit(), "2026-01-03"), true); // Saturday, daily
  const mwf = habit({ schedule: "weekdays", weekdays: [1, 3, 5] });
  assert.equal(Core.isScheduled(mwf, "2026-01-05"), true);  // Monday
  assert.equal(Core.isScheduled(mwf, "2026-01-06"), false); // Tuesday
  const every3 = habit({ schedule: "interval", intervalDays: 3, startDate: "2026-01-01" });
  assert.equal(Core.isScheduled(every3, "2026-01-04"), true);
  assert.equal(Core.isScheduled(every3, "2026-01-05"), false);
  assert.equal(Core.isScheduled(habit(), "2025-12-31"), false); // before start
  assert.equal(Core.isScheduled(habit({ schedule: "weekly" }), "2026-01-06"), true);
});

test("streak: strict, today pending, rest days, grace days", () => {
  const h = habit();
  const hist = days([["2026-01-01", 1], ["2026-01-02", 1], ["2026-01-03", 1]]);
  assert.equal(Core.streakInfo(h, hist, "2026-01-04").current, 3); // today pending
  assert.equal(Core.streakInfo(h, hist, "2026-01-05").current, 0); // missed yesterday, no grace
  const withRest = days([["2026-01-01", 1], ["2026-01-02", "rest"], ["2026-01-03", 1]]);
  assert.equal(Core.streakInfo(h, withRest, "2026-01-04").current, 2);
  const grace = habit({ graceDays: 1 });
  const missedOne = days([["2026-01-01", 1], ["2026-01-02", 1], ["2026-01-04", 1]]);
  const info = Core.streakInfo(grace, missedOne, "2026-01-05");
  assert.equal(info.current, 3);
  assert.equal(info.graceUsed, 1);
  const missedTwo = days([["2026-01-01", 1], ["2026-01-04", 1]]);
  assert.equal(Core.streakInfo(grace, missedTwo, "2026-01-05").current, 1);
  assert.equal(Core.streakInfo(h, {}, "2026-01-10").current, 0);
  assert.equal(Core.streakInfo(h, hist, "2026-01-03").best, 3);
});

test("streak: weekday schedule ignores off days; weekly counts weeks", () => {
  const mwf = habit({ schedule: "weekdays", weekdays: [1, 3, 5], startDate: "2026-01-05" });
  const hist = days([["2026-01-05", 1], ["2026-01-07", 1], ["2026-01-09", 1]]);
  assert.equal(Core.streakInfo(mwf, hist, "2026-01-11").current, 3); // Sunday, weekend not due
  const weekly = habit({ schedule: "weekly", weeklyTarget: 2, startDate: "2025-12-29" });
  const wh = days([["2025-12-29", 1], ["2025-12-31", 1], ["2026-01-05", 1], ["2026-01-07", 1], ["2026-01-12", 1]]);
  const info = Core.streakInfo(weekly, wh, "2026-01-14");
  assert.equal(info.current, 2);
  assert.equal(info.weekProgress, 1);
  assert.equal(info.atRisk, true);
});

test("count/duration targets, partial progress, avoid type", () => {
  const steps = habit({ type: "count", target: 8000, unit: "steps" });
  assert.equal(Core.isDone(steps, done(7999)), false);
  assert.equal(Core.isDone(steps, done(8000)), true);
  assert.equal(Core.progress(steps, { status: "partial", value: 4000 }), 0.5);
  assert.equal(Core.progress(steps, { status: "rest", value: 0 }), 0);
  const avoid = habit({ type: "avoid" });
  assert.equal(avoid.target, 1);
  assert.equal(Core.isDone(avoid, done(1)), true);
});

test("strength rises with completions and decays gently", () => {
  const h = habit({ startDate: "2026-01-01" });
  const perfect = {};
  for (let i = 0; i < 60; i++) perfect[Core.addDays("2026-01-01", i)] = done();
  const strong = Core.strength(h, perfect, "2026-03-01");
  assert.ok(strong > 85, `strength ${strong}`);
  const afterMiss = Core.strength(h, perfect, "2026-03-05"); // 4 missed days
  assert.ok(afterMiss > 60 && afterMiss < strong, `afterMiss ${afterMiss}`);
  assert.equal(Core.strength(h, {}, "2026-03-01"), 0);
});

test("stats windows, weekday breakdown, milestones", () => {
  const h = habit({ startDate: "2026-01-01" });
  const hist = {};
  for (let i = 0; i < 30; i++) hist[Core.addDays("2026-01-01", i)] = done();
  const st = Core.stats(h, hist, "2026-01-30");
  assert.equal(st.rate30, 100);
  assert.equal(st.totalDone, 30);
  assert.equal(st.streak.current, 30);
  assert.equal(st.nextMilestone, 50);
  assert.equal(st.byWeekday.reduce((a, w) => a + w.done, 0), 30);
  const half = Core.stats(h, days([["2026-01-29", 1]]), "2026-01-30");
  assert.ok(half.rate7 < 30);
});

test("heatmap levels", () => {
  const h = habit({ type: "count", target: 10, startDate: "2026-01-01" });
  const cols = Core.heatmap(h, { "2026-01-14": done(10), "2026-01-13": { status: "partial", value: 3, note: "", updatedAt: 0 }, "2026-01-12": { status: "rest", value: 0, note: "", updatedAt: 0 } }, "2026-01-14", 4, 1);
  assert.equal(cols.length, 4);
  assert.equal(cols.flat().length, 28);
  const levels = Object.fromEntries(cols.flat().map((c) => [c.key, c.level]));
  assert.equal(levels["2026-01-14"], 4);
  assert.equal(levels["2026-01-13"], 2);
  assert.equal(levels["2026-01-12"], 5);
});

test("goals progress for streak, total, rate", () => {
  const state = Core.defaultState(new Date(2026, 11, 16, 12));
  const p = Core.goalProgress(state.goals[0], state, "2026-12-16");
  assert.ok(p.value > 0 && p.ratio > 0 && p.ratio <= 1);
  const doneGoal = { id: "g", title: "x", habitId: "h_read", metric: "total", target: 1, deadline: "", done: false, createdAt: 0 };
  assert.equal(Core.goalProgress(doneGoal, state, "2026-12-16").complete, true);
});

test("all-habits goals work for streak, total, and rate", () => {
  const state = Core.defaultState(new Date(2026, 11, 16, 12));
  for (const metric of ["streak", "total", "rate30"]) {
    const p = Core.goalProgress({ id: "g", title: "x", habitId: "", metric, target: 1 }, state, "2026-12-16");
    assert.ok(p.value > 0, metric + " must not be stuck at zero");
  }
  const empty = Core.normalizeState({ habits: [], goals: [], checkins: {} });
  assert.equal(Core.goalProgress({ id: "g", title: "x", habitId: "", metric: "streak", target: 1 }, empty).value, 0);
});

test("credits: only A.R.J, with the project URL", () => {
  const url = "https://github.com/ARJ-CODEX/habitforge";
  for (const f of ["README.md", "GUIDE.md", "guide.js", "app.js"]) assert.ok(read(f).includes(url), f);
  for (const f of ["package.json", "desktop/package.json", "mobile/package.json"]) {
    const pkg = JSON.parse(read(f));
    assert.equal(pkg.author, "A.R.J", f);
    assert.equal(pkg.homepage, url, f);
  }
});

test("export/import round trip and hostile imports", () => {
  const state = Core.defaultState(new Date(2026, 11, 16, 12));
  const exported = JSON.stringify(Core.exportState(state));
  const imported = Core.parseImport(exported);
  assert.equal(imported.habits.length, 3);
  assert.equal(imported.checkins.h_read[Object.keys(imported.checkins.h_read)[0]].status, "done");
  assert.throws(() => Core.parseImport("not json"), /not valid JSON/);
  assert.throws(() => Core.parseImport(""), /empty/);
  assert.throws(() => Core.parseImport("{}"), /does not contain habits/);
  assert.throws(() => Core.parseImport('{"habits":[]}'), /No valid habits/);
  assert.throws(() => Core.parseImport("x".repeat(Core.LIMITS.importBytes + 1)), /too large/);
  assert.throws(() => Core.parseImport("[1,2]"), /not recognized/);
  const hostile = Core.parseImport(JSON.stringify({ habits: [{ name: "Ok", type: "evil" }], checkins: { ghost: {} } }));
  assert.equal(hostile.habits[0].type, "binary");
});

test("CSV export escapes quotes and includes units", () => {
  const state = Core.normalizeState({
    habits: [{ id: "h1", name: 'Read "daily"', type: "duration", target: 20, unit: "minutes", startDate: "2026-01-01" }],
    checkins: { h1: { "2026-01-01": { status: "done", value: 25, note: 'said "hi"', updatedAt: 0 } } }
  });
  const csv = Core.exportCsv(state);
  assert.match(csv, /"Read ""daily""/);
  assert.match(csv, /"minutes"/);
  assert.match(csv, /said ""hi""/);
});

test("reminders due logic: time, done, rest, schedule, once per day", () => {
  const state = Core.normalizeState({
    habits: [
      { id: "a", name: "A", reminderTime: "07:30", startDate: "2026-01-01" },
      { id: "b", name: "B", reminderTime: "23:00", startDate: "2026-01-01" },
      { id: "c", name: "C", reminderTime: "07:00", startDate: "2026-01-01" },
      { id: "d", name: "D", reminderTime: "07:00", archived: true, startDate: "2026-01-01" }
    ],
    checkins: { c: { "2026-01-05": done() } }
  });
  const now = new Date(2026, 0, 5, 8, 0);
  assert.deepEqual(Core.remindersDue(state, now, {}).map((h) => h.id), ["a"]);
  assert.deepEqual(Core.remindersDue(state, now, { a: "2026-01-05" }), []);
});

test("large workload stays fast and bounded", () => {
  const habits = Array.from({ length: 100 }, (_, i) => ({
    id: `h${i}`, name: `Habit ${i}`, startDate: "2023-01-01", graceDays: 1
  }));
  const checkins = {};
  for (const h of habits) {
    checkins[h.id] = {};
    for (let d = 0; d < 1000; d += 2) checkins[h.id][Core.addDays("2023-01-01", d)] = done();
  }
  const state = Core.normalizeState({ habits, checkins });
  const start = Date.now();
  for (const h of state.habits) Core.stats(h, state.checkins[h.id], "2026-01-01");
  assert.ok(Date.now() - start < 3000, "stats for 100 habits x 500 check-ins");
});

test("installable packaging: manifest, icons, workflows, desktop security", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.name, "HabitForge");
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.icons.some((i) => i.sizes === "192x192"));
  assert.ok(manifest.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable"));
  for (const f of ["icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "favicon.ico", "icon.svg", "icon-1024.png"])
    assert.ok(fs.statSync(path.join(root, f)).size > 500, f);
  const pngSize = (f) => { const b = fs.readFileSync(path.join(root, f)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  assert.deepEqual(pngSize("icon-512.png"), [512, 512]);
  assert.deepEqual(pngSize("icon-192.png"), [192, 192]);
  assert.deepEqual(pngSize("icon-1024.png"), [1024, 1024]);
  assert.deepEqual(pngSize("icon-maskable-512.png"), [512, 512]);
  assert.deepEqual(pngSize("apple-touch-icon.png"), [180, 180]);
  assert.ok(fs.statSync(path.join(root, "docs/icon-framing.png")).size > 500, "framing proof");
  // RGBA (transparent outside the frame) for the framed icons
  for (const f of ["icon-1024.png", "icon-512.png", "icon-192.png", "apple-touch-icon.png"])
    assert.equal(fs.readFileSync(path.join(root, f))[25], 6, f + " must be RGBA");
  // ICO carries every Windows/favicon size
  const ico = fs.readFileSync(path.join(root, "favicon.ico"));
  const icoSizes = [];
  for (let i = 0; i < ico.readUInt16LE(4); i++) icoSizes.push(ico[6 + i * 16] || 256);
  assert.deepEqual(icoSizes.sort((a, b) => a - b), [16, 32, 48, 64, 128, 256]);
  // Fused streak-flame + check + calendar-chain mark, FORGE palette, no white/off-white;
  // the embedded in-app icon is the same artwork as icon.svg.
  const svg = read("icon.svg"), html = read("index.html");
  for (const needle of ["M276 62", "M196 280 L242 324 L332 216", 'x="90" y="316"', "#0b0b0f", "#d4af37", "#d90429"]) {
    assert.ok(svg.includes(needle), "icon.svg: " + needle);
    assert.ok(html.includes(needle), "embedded icon: " + needle);
  }
  assert.doesNotMatch(svg + html.match(/brand-icon[\s\S]*?<\/span>/)[0], /#fff|#ffffff|white/i);
  const main = read("desktop/main.js");
  for (const needle of ["contextIsolation: true", "nodeIntegration: false", "sandbox: true", "requestSingleInstanceLock", "setWindowOpenHandler"])
    assert.ok(main.includes(needle), needle);
  const desktopPkg = JSON.parse(read("desktop/package.json"));
  assert.deepEqual(desktopPkg.build.win.target, ["nsis", "portable"]);
  const cap = JSON.parse(read("mobile/capacitor.config.json"));
  assert.equal(cap.appId, "io.github.arjcodex.habitforge");
  // Package identity must match the previously released APK (1.1.4):
  // applicationId is the install identity; namespace/Java package may differ.
  assert.match(read("mobile/android/app/build.gradle"), /applicationId "io\.github\.arjcodex\.habitforge"/);
  assert.ok(read("mobile/android/app/src/main/AndroidManifest.xml").includes("com.arj.habitforge.WIDGET_CHECK"));
  assert.ok(read("mobile/android/app/src/main/java/com/arj/habitforge/HabitWidgetProvider.java").includes("com.arj.habitforge.WIDGET_CHECK"));
  assert.equal(cap.server.cleartext, false);
  assert.match(read(".github/workflows/android.yml"), /assembleDebug/);
  assert.match(read(".github/workflows/windows.yml"), /npm run dist/);
  assert.match(read("LICENSE"), /A\.R\.J Proprietary License/);
  assert.doesNotMatch(read("LICENSE"), /MIT License/);
});

test("brand, language, guide, and no-HTML-injection rules", () => {
  const html = read("index.html"), app = read("app.js"), css = read("style.css");
  assert.match(html, /HabitForge/);
  assert.match(html, /Content-Security-Policy/);
  assert.equal((app.match(/innerHTML/g) || []).length, 1); // only static SVG ring template
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /#0b0b0f/);
  for (const f of ["README.md", "GUIDE.md", "CHANGELOG.md", "docs/RESEARCH.md", "docs/LESSONS_LEARNED.md"]) {
    const text = read(f);
    assert.ok(text.length > 400, f);
    assert.doesNotMatch(text, /ARJO/, f + " must not mix brands");
  }
  assert.match(read("GUIDE.md"), /Android/);
  assert.match(read("GUIDE.md"), /Windows/);
  assert.match(read("guide.js"), /Install HabitForge/);
});

/* ---------- Pro path: entitlements, license, support placeholders ---------- */
// Test-only key vector (payload TESTKEY23456 + checksum); never shipped in UI/docs.
const TEST_KEY = "HF-PRO-TEST-KEY2-3456-7GCB";

test("entitlements: free is complete, Pro only adds extras", () => {
  const free = Core.entitlements(Core.defaultState(new Date(2026, 11, 16, 12)));
  assert.equal(free.plan, "free");
  for (const f of Core.FEATURES.filter((x) => x.tier === "free"))
    assert.equal(free.features[f.id], true, f.id + " must stay free");
  for (const f of Core.FEATURES.filter((x) => x.tier === "pro"))
    assert.equal(free.features[f.id], false, f.id + " is a Pro extra");
  assert.ok(Core.FEATURES.some((f) => f.tier === "pro"), "Pro must add something real");
  assert.equal(Core.hasFeature(Core.defaultState(), "noSuchFeature"), false);
  assert.equal(Core.hasFeature(null, "habitTracking"), true);
  const proState = { ...Core.defaultState(), pro: Core.activateLicense(TEST_KEY).pro };
  const pro = Core.entitlements(proState);
  assert.equal(pro.plan, "pro");
  for (const f of Core.FEATURES) assert.equal(pro.features[f.id], true, f.id);
});

test("license key validation is local format + checksum, with clear reasons", () => {
  assert.equal(Core.validateLicenseKey(TEST_KEY).ok, true);
  assert.equal(Core.validateLicenseKey(TEST_KEY.toLowerCase().replace(/-/g, " ")).ok, true);
  assert.equal(Core.validateLicenseKey(TEST_KEY.replace(/-/g, "")).normalized, TEST_KEY);
  assert.equal(Core.validateLicenseKey("").reason, "empty");
  assert.equal(Core.validateLicenseKey("hello").reason, "format");
  assert.equal(Core.validateLicenseKey("HF-PRO-TEST-KEY2-3456").reason, "format");
  assert.equal(Core.validateLicenseKey("HF-PRO-TEST-KEY2-3456-7GCX").reason, "checksum");
  assert.equal(Core.validateLicenseKey("HF-PRO-TEST-KEY2-3456-7GCB0").reason, "format");
  // Ambiguous characters I/O/0/1 are not in the key alphabet.
  assert.equal(Core.validateLicenseKey("HF-PRO-TEST-KEYI-3456-7GCB").reason, "format");
  assert.equal(Core.validateLicenseKey(null).reason, "empty");
  assert.match(Core.validateLicenseKey("nope").message, /HF-PRO/);
});

test("activation stores only last group + fingerprint; hostile pro state resets to free", () => {
  const result = Core.activateLicense(TEST_KEY, 1767225600000);
  assert.equal(result.ok, true);
  assert.equal(result.pro.plan, "pro");
  assert.equal(result.pro.keyLast4, "7GCB");
  assert.match(result.pro.fingerprint, /^[0-9a-f]{16}$/);
  assert.ok(!JSON.stringify(result.pro).includes("TEST"), "full key must not be stored");
  assert.equal(Core.activateLicense("HF-PRO-TEST-KEY2-3456-7GCX").ok, false);
  const kept = Core.normalizeState({ habits: [{ name: "A" }], pro: result.pro });
  assert.equal(kept.pro.plan, "pro");
  for (const hostile of [
    { plan: "pro" }, { plan: "pro", fingerprint: "x", keyLast4: "7GCB" },
    { plan: "pro", fingerprint: "3c99d8602778eb24", keyLast4: "!!" },
    { plan: "lifetime", fingerprint: "3c99d8602778eb24", keyLast4: "7GCB" },
    "pro", null
  ]) assert.equal(Core.normalizeState({ habits: [{ name: "A" }], pro: hostile }).pro.plan, "free");
  assert.equal(Core.defaultState().pro.plan, "free");
});

test("backups never carry or import the Pro license", () => {
  const state = { ...Core.defaultState(new Date(2026, 11, 16, 12)), pro: Core.activateLicense(TEST_KEY).pro };
  const exported = Core.exportState(state);
  assert.equal(exported.data.pro.plan, "free");
  assert.ok(!JSON.stringify(exported).includes(state.pro.fingerprint));
  const crafted = JSON.stringify({ habits: [{ name: "A" }], pro: Core.activateLicense(TEST_KEY).pro });
  assert.equal(Core.parseImport(crafted).pro.plan, "free");
});

test("support config ships as honest placeholders: nothing buyable, no invented wallets", () => {
  const cfg = Core.SUPPORT_CONFIG;
  assert.equal(cfg.checkoutUrl, "");
  assert.equal(cfg.sponsorUrl, "");
  assert.equal(cfg.crypto.enabled, false);
  assert.equal(cfg.crypto.provider, "");
  assert.deepEqual([...cfg.crypto.wallets], []);
  const app = read("app.js");
  assert.match(app, /SUPPORT_CONFIG/);
  assert.match(app, /not available yet/);
  assert.match(app, /no payment is taken/i);
  assert.match(app, /not copy protection/);
  for (const f of ["core.js", "app.js", "README.md", "GUIDE.md", "guide.js"]) {
    const text = read(f);
    assert.doesNotMatch(text, /0x[0-9a-fA-F]{40}/, f + " must not contain a wallet address");
    assert.doesNotMatch(text, /TEST-KEY2/, f + " must not ship the test key");
  }
  for (const f of ["README.md", "GUIDE.md", "guide.js"]) {
    assert.match(read(f), /Pro cannot be bought yet/, f);
    assert.match(read(f), /free( plan)? is (the complete|genuinely complete)/i, f);
  }
});

test("advanced insights summarize across habits and handle empty state", () => {
  const state = Core.defaultState(new Date(2026, 11, 16, 12));
  const ins = Core.advancedInsights(state, "2026-12-16");
  assert.equal(ins.habitCount, 3);
  assert.ok(ins.totalCompletions > 0);
  assert.ok(ins.longestCurrentStreak > 0);
  assert.ok(ins.averageStrength >= 0 && ins.averageStrength <= 100);
  assert.ok(ins.bestWeekday >= 0 && ins.bestWeekday <= 6);
  assert.ok(ins.mostConsistentHabit.length > 0);
  assert.equal(Core.advancedInsights(Core.normalizeState({ habits: [] })), null);
});

test("grace days forgive consecutive misses and replenish on completion", () => {
  const grace = habit({ graceDays: 1, startDate: "2026-01-01" });
  // done, miss, done, miss, done: each single miss is forgiven
  const hist = days([["2026-01-01", 1], ["2026-01-03", 1], ["2026-01-05", 1]]);
  assert.equal(Core.streakInfo(grace, hist, "2026-01-06").current, 3);
  assert.equal(Core.streakInfo(grace, hist, "2026-01-06").best, 3);
  // two consecutive misses still break it
  const broken = days([["2026-01-01", 1], ["2026-01-04", 1]]);
  assert.equal(Core.streakInfo(grace, broken, "2026-01-05").current, 1);
});

test("weekly habits are judged by the week, not the day", () => {
  const weekly = habit({ schedule: "weekly", weeklyTarget: 3, startDate: "2025-12-29" }); // Monday
  const hist = {};
  for (let w = 0; w < 5; w++) for (const off of [0, 2, 4])
    hist[Core.addDays("2025-12-29", w * 7 + off)] = done();
  const st = Core.stats(weekly, hist, "2026-02-01"); // Sunday, 5 perfect weeks
  assert.equal(st.rate7, 100);
  assert.ok(st.rate30 >= 90, `weekly rate30 ${st.rate30} (rolling window vs expected completions)`);
  assert.ok(st.strength > 50, `weekly strength ${st.strength}`);
  const state = Core.normalizeState({ habits: [{ ...weekly }], checkins: { h1: hist } });
  const summary = Core.todaySummary(state, "2026-02-01");
  assert.equal(summary.counted, 0); // target met: not counted against today
  assert.equal(summary.ratio, 1);
  assert.equal(Core.weekProgress(weekly, hist, "2026-02-01").met, true);
  // heatmap: empty weekly days are neutral, not scheduled misses
  const levels = Object.fromEntries(Core.heatmap(weekly, hist, "2026-02-01", 2, 1).flat().map((c) => [c.key, c.level]));
  assert.equal(levels["2026-01-27"], 0);
  // no reminder once the weekly target is met
  const remState = Core.normalizeState({
    habits: [{ id: "w", name: "W", schedule: "weekly", weeklyTarget: 1, reminderTime: "07:00", startDate: "2026-01-05" }],
    checkins: { w: { "2026-01-05": done() } }
  });
  assert.deepEqual(Core.remindersDue(remState, new Date(2026, 0, 7, 8, 0), {}), []);
});

test("stats exclude future entries and never round up to 100", () => {
  const h = habit({ startDate: "2026-01-01" });
  const hist = { "2026-01-01": done(), "2027-01-01": done(), "2025-12-31": done() };
  assert.equal(Core.stats(h, hist, "2026-01-02").totalDone, 1);
  const almost = {};
  for (let i = 0; i < 90; i++) if (i !== 45) almost[Core.addDays("2026-01-01", i)] = done();
  assert.equal(Core.stats(h, almost, "2026-03-31").rate90, 99);
});

test("import preview summary, merge, daily notes, compact round trip", () => {
  const cur = Core.normalizeState({
    habits: [{ id: "a", name: "A", startDate: "2026-01-01" }],
    checkins: { a: { "2026-01-01": { status: "partial", value: 1, note: "old", updatedAt: 100 } } },
    dailyNotes: { "2026-01-01": "current note" }
  });
  const imp = Core.normalizeState({
    habits: [{ id: "a", name: "A renamed", startDate: "2026-01-01" }, { id: "b", name: "B", startDate: "2026-01-01" }],
    checkins: {
      a: { "2026-01-01": { status: "done", value: 1, note: "newer", updatedAt: 200 } },
      b: { "2026-01-02": done() }
    },
    goals: [{ id: "g1", title: "Goal", habitId: "b" }],
    dailyNotes: { "2026-01-01": "imported note", "2026-01-02": "other day" }
  });
  const summary = Core.importSummary(imp);
  assert.deepEqual([summary.habits, summary.checkins, summary.goals, summary.dailyNotes], [2, 2, 1, 2]);
  assert.equal(summary.earliest, "2026-01-01");
  const merged = Core.mergeStates(cur, imp);
  assert.equal(merged.habits.length, 2);
  assert.equal(merged.habits.find((x) => x.id === "a").name, "A"); // current definition kept
  assert.equal(merged.checkins.a["2026-01-01"].note, "newer"); // newer check-in wins
  assert.equal(merged.dailyNotes["2026-01-01"], "current note");
  assert.equal(merged.dailyNotes["2026-01-02"], "other day");
  // compact serialize/export round trips, legacy object form still imports
  const back = Core.deserializeState(Core.serializeState(merged));
  assert.equal(back.checkins.a["2026-01-01"].status, "done");
  assert.equal(Core.parseImport(JSON.stringify(Core.exportState(merged))).habits.length, 2);
  const legacy = Core.parseImport(JSON.stringify({
    habits: [{ id: "h", name: "Old", startDate: "2026-01-01" }],
    checkins: { h: { "2026-01-01": { status: "done", value: 1 } } }
  }));
  assert.equal(legacy.checkins.h["2026-01-01"].status, "done");
  assert.throws(() => Core.parseImport(JSON.stringify({ version: 99, data: { habits: [{ name: "x" }] } })),
    /newer HabitForge/);
});

test("reminder snooze/dismiss state and hostile ids and CSV formulas", () => {
  const state = Core.normalizeState({
    habits: [{ id: "a", name: "A", reminderTime: "07:30", startDate: "2026-01-01" }]
  });
  const now = new Date(2026, 0, 5, 8, 0);
  assert.equal(Core.remindersDue(state, now, {}).length, 1);
  assert.deepEqual(Core.remindersDue(state, now, { a: { date: "2026-01-05", until: now.getTime() + 3600000 } }), []);
  assert.equal(Core.remindersDue(state, now, { a: { date: "2026-01-05", until: now.getTime() - 1000 } }).length, 1);
  assert.deepEqual(Core.remindersDue(state, now, { a: { date: "2026-01-05", dismissed: true } }), []);
  const hostile = Core.normalizeState({
    habits: [{ id: "__proto__", name: "Evil", startDate: "2026-01-01" }],
    checkins: { "__proto__": { "2026-01-01": done() } }
  });
  assert.notEqual(hostile.habits[0].id, "__proto__");
  assert.equal({}.polluted, undefined);
  const csv = Core.exportCsv(Core.normalizeState({
    habits: [{ id: "h", name: "=2+2", startDate: "2026-01-01" }],
    checkins: { h: { "2026-01-01": { status: "done", value: 1, note: "@cmd" } } }
  }));
  assert.match(csv, /"'=2\+2"/);
  assert.match(csv, /"'@cmd"/);
});

test("templates are valid habit drafts", () => {
  assert.ok(Core.TEMPLATES.length >= 5);
  for (const t of Core.TEMPLATES) {
    const clean = Core.normalizeHabit({ ...t, startDate: "2026-01-01" }, new Set());
    assert.ok(clean && clean.name === t.name, t.name);
  }
});
