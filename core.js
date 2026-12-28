/* HabitForge core logic. Copyright (c) A.R.J. All rights reserved. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HabitForgeCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const VERSION = 2;
  const LIMITS = Object.freeze({
    habits: 200, goals: 100, categories: 50, checkinsPerHabit: 3650,
    name: 80, category: 40, unit: 24, note: 280, cue: 160, dailyNote: 500, dailyNotes: 3650,
    importBytes: 20_000_000, targetMax: 100000, graceMax: 7
  });
  const TYPES = ["binary", "count", "duration", "avoid"];
  const SCHEDULES = ["daily", "weekdays", "weekly", "interval"];
  const STATUSES = ["done", "partial", "rest", "skip"];
  const MILESTONES = [3, 7, 14, 21, 30, 50, 66, 100, 180, 365];
  const DEFAULT_CATEGORIES = ["Health", "Mind", "Work", "Home", "Learning", "Fitness", "Other"];
  /* Starter templates: one tap fills the editor; everything stays editable. */
  const TEMPLATES = Object.freeze([
    { name: "Read 20 minutes", type: "duration", schedule: "daily", target: 20, unit: "minutes", category: "Learning", cue: "After dinner" },
    { name: "Walk 8000 steps", type: "count", schedule: "weekdays", weekdays: [1, 2, 3, 4, 5], target: 8000, unit: "steps", category: "Fitness", cue: "After lunch" },
    { name: "Meditate", type: "binary", schedule: "weekly", weeklyTarget: 3, category: "Mind", cue: "After waking up" },
    { name: "Drink 8 glasses of water", type: "count", schedule: "daily", target: 8, unit: "glasses", category: "Health", cue: "With each meal" },
    { name: "No added sugar", type: "avoid", schedule: "daily", category: "Health", cue: "At meals" },
    { name: "Practice a language", type: "duration", schedule: "weekly", weeklyTarget: 4, target: 15, unit: "minutes", category: "Learning", cue: "After breakfast" }
  ]);

  /* ---------- Plans, entitlements, and support configuration ----------
     Free is the complete habit tracker: every feature that shipped free
     stays free. Pro only adds extras on top (see FEATURES). Nothing in
     the free tier is reduced to push an upgrade.

     SUPPORT_CONFIG holds the owner's public payment details. It ships
     empty on purpose: no checkout, sponsor page, crypto provider, or
     wallet address is configured yet, so the app must not invent one or
     pretend a payment can be taken. When A.R.J supplies real public
     details, fill these fields in; the UI enables itself from here. */
  const SUPPORT_CONFIG = Object.freeze({
    checkoutUrl: "",          // Pro checkout page (not configured yet)
    sponsorUrl: "",           // Sponsor page (not configured yet)
    crypto: Object.freeze({
      enabled: false,         // Crypto payment gateway (not configured yet)
      provider: "",
      wallets: Object.freeze([]) // [{ currency, network, address }] once supplied
    })
  });
  const FEATURES = Object.freeze([
    { id: "habitTracking", tier: "free", label: "Habits, schedules, targets, categories, and archiving" },
    { id: "streaks", tier: "free", label: "Streaks with grace and rest days, habit strength, and milestones" },
    { id: "calendar", tier: "free", label: "Calendar review/correction and 26-week heatmaps" },
    { id: "statistics", tier: "free", label: "Statistics: 7/30/90-day rates, weekday patterns, totals" },
    { id: "goals", tier: "free", label: "Goals for streaks, totals, and 30-day completion rate" },
    { id: "reminders", tier: "free", label: "Up to 4 reminders per habit, plus cue chaining (after another habit)" },
    { id: "backupExport", tier: "free", label: "JSON backup export/import and CSV export/import with duplicate preview" },
    { id: "homeWidget", tier: "free", label: "Android home-screen widget with one-tap check-in" },
    { id: "habitLinks", tier: "free", label: "Plain-language links between habits (which habits move together)" },
    { id: "progressCard", tier: "free", label: "Shareable progress card made on this device" },
    { id: "advancedInsights", tier: "pro", label: "Advanced insights across all habits (best weekday, consistency, average strength)" },
    { id: "extendedHeatmap", tier: "pro", label: "Extended 52-week heatmap on each habit" }
  ]);
  const freePro = () => ({ plan: "free", source: "", keyLast4: "", fingerprint: "", activatedAt: 0 });

  /* License keys are validated locally only: format plus a checksum,
     checked on this device with no server, account, or network. That is
     an honest convenience gate for keys A.R.J issues, not copy
     protection; anyone who edits local storage can change the plan, and
     the app says so instead of pretending otherwise.
     Format: HF-PRO-XXXX-XXXX-XXXX-CCCC (C = checksum of the 12 X chars). */
  const KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I, O, 0, 1
  function fnv1a(text, seed) {
    let hash = seed >>> 0;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }
  function licenseChecksum(payload) {
    let hash = fnv1a("HabitForge-Pro-v1:" + payload, 0x811c9dc5);
    let out = "";
    for (let i = 0; i < 4; i++) {
      out += KEY_ALPHABET[hash % KEY_ALPHABET.length];
      hash = fnv1a(out + payload, hash ^ 0x9e3779b9);
    }
    return out;
  }
  function normalizeLicenseKey(raw) {
    if (typeof raw !== "string") return "";
    return raw.toUpperCase().replace(/[\s-]+/g, "");
  }
  function validateLicenseKey(raw) {
    const compact = normalizeLicenseKey(raw);
    if (!compact) return { ok: false, reason: "empty", message: "Enter a license key first." };
    const match = /^HFPRO([A-HJ-NP-Z2-9]{12})([A-HJ-NP-Z2-9]{4})$/.exec(compact);
    if (!match) return { ok: false, reason: "format", message: "That key does not match the HabitForge format HF-PRO-XXXX-XXXX-XXXX-XXXX. Check for typing mistakes and try again." };
    if (licenseChecksum(match[1]) !== match[2])
      return { ok: false, reason: "checksum", message: "That key failed its checksum, so it is not a valid HabitForge Pro key. Check each character and try again." };
    const groups = compact.slice(5).match(/.{4}/g);
    return { ok: true, reason: "", message: "", normalized: "HF-PRO-" + groups.join("-"), keyLast4: match[2] };
  }
  /* Only a fingerprint and the last group are stored, never the full key,
     so a shared backup or screenshot cannot leak the key itself. */
  function licenseFingerprint(normalized) {
    const a = fnv1a("HabitForge-key:" + normalized, 0x811c9dc5);
    const b = fnv1a(normalized + ":HabitForge-key", 0x01000193);
    return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
  }
  function normalizePro(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || raw.plan !== "pro") return freePro();
    if (typeof raw.fingerprint !== "string" || !/^[0-9a-f]{16}$/.test(raw.fingerprint)) return freePro();
    if (typeof raw.keyLast4 !== "string" || !/^[A-HJ-NP-Z2-9]{4}$/.test(raw.keyLast4)) return freePro();
    return {
      plan: "pro", source: "license-key", keyLast4: raw.keyLast4,
      fingerprint: raw.fingerprint,
      activatedAt: int(raw.activatedAt, 0, 4102444800000, 0)
    };
  }
  function activateLicense(rawKey, now = Date.now()) {
    const result = validateLicenseKey(rawKey);
    if (!result.ok) return { ok: false, reason: result.reason, message: result.message, pro: null };
    return {
      ok: true, reason: "", message: "HabitForge Pro is active on this device.",
      pro: {
        plan: "pro", source: "license-key", keyLast4: result.keyLast4,
        fingerprint: licenseFingerprint(result.normalized),
        activatedAt: int(now, 0, 4102444800000, Date.now())
      }
    };
  }
  function entitlements(state) {
    const pro = normalizePro(state && state.pro);
    const features = {};
    for (const f of FEATURES) features[f.id] = f.tier === "free" || pro.plan === "pro";
    return { plan: pro.plan, pro, features };
  }
  const hasFeature = (state, featureId) => entitlements(state).features[featureId] === true;

  /* ---------- Civil-date math (timezone-safe: keys are local calendar dates) ---------- */
  const pad = (n) => String(n).padStart(2, "0");
  /* Integer civil-date arithmetic (days-from-civil): no Date objects in hot
     loops, so years of history across many habits stay fast, and DST or
     timezone can never shift a calendar date. */
  function daysFromCivil(y, m, d) {
    y -= m <= 2 ? 1 : 0;
    const era = Math.floor(y / 400);
    const yoe = y - era * 400;
    const mp = (m + 9) % 12;
    const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
    const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    return era * 146097 + doe - 719468;
  }
  function civilFromDays(z) {
    z += 719468;
    const era = Math.floor(z / 146097);
    const doe = z - era * 146097;
    const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    const y = yoe + era * 400;
    const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    const mp = Math.floor((5 * doy + 2) / 153);
    const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
    const m = mp + (mp < 10 ? 3 : -9);
    return [m <= 2 ? y + 1 : y, m, d];
  }
  const keyToDays = (key) => daysFromCivil(+key.slice(0, 4), +key.slice(5, 7), +key.slice(8, 10));
  const daysToKey = (z) => { const [y, m, d] = civilFromDays(z); return `${String(y).padStart(4, "0")}-${pad(m)}-${pad(d)}`; };
  function isDateKey(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    const [yy, mm, dd] = civilFromDays(daysFromCivil(y, m, d));
    return yy === y && mm === m && dd === d;
  }
  function todayKey(now = new Date()) {
    return `${String(now.getFullYear()).padStart(4, "0")}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }
  function addDays(key, n) { return daysToKey(keyToDays(key) + n); }
  function diffDays(a, b) { return keyToDays(a) - keyToDays(b); }
  function weekday(key) { return ((keyToDays(key) + 4) % 7 + 7) % 7; } // 1970-01-01 = Thursday; 0=Sunday
  function weekStartKey(key, weekStartsOn = 1) {
    const delta = (weekday(key) - weekStartsOn + 7) % 7;
    return addDays(key, -delta);
  }
  function monthKeys(year, month) { // month 1-12
    const first = `${String(year).padStart(4, "0")}-${pad(month)}-01`;
    const next = month === 12 ? `${String(year + 1).padStart(4, "0")}-01-01` : `${String(year).padStart(4, "0")}-${pad(month + 1)}-01`;
    const out = []; for (let k = first; k < next; k = addDays(k, 1)) out.push(k);
    return out;
  }
  function dateRange(endKey, days) {
    const out = []; for (let i = days - 1; i >= 0; i--) out.push(addDays(endKey, -i));
    return out;
  }

  /* ---------- Sanitizers (hostile input) ---------- */
  const str = (v, max, fallback = "") =>
    typeof v === "string"
      ? Array.from(v.replace(/[\u0000-\u001f\u007f]/g, " ").trim()).slice(0, max).join("") || fallback
      : fallback;
  const normalizeDigits = (v) => String(v ?? "")
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\u066b/g, ".").replace(/\u066c/g, "");
  const num = (v, min, max, fallback) => {
    const n = typeof v === "number" ? v : Number(normalizeDigits(v).trim());
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  const int = (v, min, max, fallback) => Math.round(num(v, min, max, fallback));
  const bool = (v, fallback = false) => (typeof v === "boolean" ? v : fallback);
  let counter = 0;
  function uid(prefix = "h") {
    counter = (counter + 1) % 1e6;
    const rand = typeof crypto !== "undefined" && crypto.getRandomValues
      ? Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(36).padStart(2, "0")).join("")
      : Math.random().toString(36).slice(2, 12);
    return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${rand}`.slice(0, 40);
  }
  /* Other Object.prototype names (toString, valueOf, hasOwnProperty, ...)
     stay valid ids so imported habits keep their check-ins; every
     check-in container below is therefore null-prototype (and app.js
     guards with hasOwnProperty), so those ids can never resolve to an
     inherited function and swallow a check-in. */
  const cleanId = (v, prefix) =>
    typeof v === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(v) &&
    !["__proto__", "constructor", "prototype"].includes(v) ? v : uid(prefix);
  const cleanTime = (v) =>
    typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : "";

  function normalizeHabit(raw, seen) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const name = str(raw.name, LIMITS.name);
    if (!name) return null;
    let id = cleanId(raw.id, "h");
    while (seen.has(id)) id = uid("h");
    seen.add(id);
    const type = TYPES.includes(raw.type) ? raw.type : "binary";
    const schedule = SCHEDULES.includes(raw.schedule) ? raw.schedule : "daily";
    let weekdays = Array.isArray(raw.weekdays)
      ? [...new Set(raw.weekdays.map((d) => int(d, 0, 6, -1)).filter((d) => d >= 0))].sort()
      : [1, 2, 3, 4, 5];
    if (schedule === "weekdays" && !weekdays.length) weekdays = [1, 2, 3, 4, 5];
    const startDate = isDateKey(raw.startDate) ? raw.startDate : todayKey();
    // Interval phase anchor: preserved separately so moving startDate
    // earlier (e.g. CSV history import) never shifts scheduled days.
    const anchorDate = isDateKey(raw.anchorDate) ? raw.anchorDate : startDate;
    const habit = {
      id, name, type, schedule, weekdays,
      category: str(raw.category, LIMITS.category, "Other"),
      target: type === "binary" || type === "avoid" ? 1 : num(raw.target, 0.01, LIMITS.targetMax, type === "duration" ? 20 : 1),
      unit: str(raw.unit, LIMITS.unit, type === "duration" ? "minutes" : type === "count" ? "times" : ""),
      weeklyTarget: int(raw.weeklyTarget, 1, 7, 3),
      intervalDays: int(raw.intervalDays, 2, 30, 2),
      graceDays: int(raw.graceDays, 0, LIMITS.graceMax, 1),
      cue: str(raw.cue, LIMITS.cue),
      // Up to 4 reminder times; reminderTime mirrors the first so data
      // stays readable by older builds (they remind once, never crash).
      reminderTimes: [...new Set([cleanTime(raw.reminderTime),
        ...(Array.isArray(raw.reminderTimes) ? raw.reminderTimes.map(cleanTime) : [])]
        .filter(Boolean))].sort().slice(0, 4),
      reminderTime: "",
      cueAfterHabitId: typeof raw.cueAfterHabitId === "string" &&
        /^[A-Za-z0-9_-]{1,40}$/.test(raw.cueAfterHabitId) ? raw.cueAfterHabitId : "",
      startDate, anchorDate,
      archived: bool(raw.archived),
      createdAt: int(raw.createdAt, 0, 4102444800000, Date.now()),
      sortOrder: int(raw.sortOrder, 0, 100000, 0)
    };
    habit.reminderTime = habit.reminderTimes[0] || "";
    if (habit.cueAfterHabitId === habit.id) habit.cueAfterHabitId = "";
    return habit;
  }

  function normalizeCheckins(raw, habitIds) {
    const out = Object.create(null); // habit ids may shadow Object.prototype names
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    for (const [habitId, days] of Object.entries(raw)) {
      if (!habitIds.has(habitId) || !days || typeof days !== "object") continue;
      const clean = {};
      // Compact rows [date, statusCode, value?, note?, updatedAt?] from
      // serializeState/exportState, or the legacy {date: entry} object.
      // An empty note is omitted entirely, so a numeric fourth field is
      // updatedAt; older rows carry "" there and updatedAt fifth.
      const entries = Array.isArray(days)
        ? days.filter((r) => Array.isArray(r) &&
              (isDateKey(r[0]) || (Number.isInteger(r[0]) && r[0] > -100000 && r[0] < 200000)))
            .map((r) => [typeof r[0] === "number" ? daysToKey(r[0]) : r[0], {
              status: { d: "done", p: "partial", r: "rest", s: "skip" }[r[1]] || r[1],
              value: r[2], note: typeof r[3] === "string" ? r[3] : undefined,
              // Compact rows store updatedAt as epoch seconds so a newer
              // same-day edit still wins a merge; legacy rows stored a day
              // number (<100000) and object rows may carry epoch ms.
              updatedAt: (() => { const u = typeof r[3] === "number" ? r[3] : r[4];
                return typeof u === "number" && u < 100000 ? u * 86400000
                  : typeof u === "number" && u < 10000000000 ? u * 1000 : u; })()
            }])
        : Object.keys(days).filter(isDateKey).map((k) => [k, days[k]]);
      let sorted = true;
      for (let i = 1; i < entries.length; i++) if (entries[i][0] < entries[i - 1][0]) { sorted = false; break; }
      if (!sorted) entries.sort((a, b) => (a[0] < b[0] ? -1 : 1));
      // An unknown/missing status is invalid data, not a completed day:
      // drop the entry (import preview counts it as skipped) instead of
      // fabricating a "done" check-in that inflates streaks and rates.
      const validEntries = entries.filter(([, c]) => c && typeof c === "object" && !Array.isArray(c) &&
        STATUSES.includes(c.status));
      for (const [key, c] of validEntries.slice(-LIMITS.checkinsPerHabit)) {
        const status = c.status;
        clean[key] = {
          status,
          // Compact rows omit the default value (1 for done, 0 otherwise);
          // a missing value must restore that default, not Number("") === 0.
          value: typeof c.value === "number" && Number.isFinite(c.value)
            ? Math.min(LIMITS.targetMax, Math.max(0, c.value))
            : c.value === undefined || c.value === null || c.value === ""
              ? (status === "done" ? 1 : 0)
              : num(c.value, 0, LIMITS.targetMax, status === "done" ? 1 : 0),
          note: typeof c.note === "string" && c.note.length <= LIMITS.note && !/[\u0000-\u001f\u007f]/.test(c.note)
            ? c.note.trim() : str(c.note, LIMITS.note),
          updatedAt: typeof c.updatedAt === "number" && Number.isFinite(c.updatedAt)
            ? Math.min(4102444800000, Math.max(0, Math.round(c.updatedAt))) : 0
        };
      }
      if (Object.keys(clean).length) out[habitId] = clean;
    }
    return out;
  }

  function normalizeGoal(raw, seen, habitIds, dropDangling = false) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const title = str(raw.title, LIMITS.name);
    if (!title) return null;
    // On import, a goal linked to a habit that is not in the backup
    // (dropped by the habit cap or dangling) is dropped and counted in
    // the preview, never silently retargeted to "All habits" -- the
    // same rule as deleting a habit in the app. Live-store loads keep
    // the legacy retarget so existing data is never lost on upgrade.
    if (dropDangling && raw.habitId && !habitIds.has(raw.habitId)) return null;
    let id = cleanId(raw.id, "g");
    while (seen.has(id)) id = uid("g");
    seen.add(id);
    return {
      id, title,
      habitId: habitIds.has(raw.habitId) ? raw.habitId : "",
      metric: ["streak", "total", "rate30"].includes(raw.metric) ? raw.metric : "streak",
      target: num(raw.target, 1, LIMITS.targetMax, 30),
      deadline: isDateKey(raw.deadline) ? raw.deadline : "",
      done: bool(raw.done),
      createdAt: int(raw.createdAt, 0, 4102444800000, Date.now())
    };
  }

  function defaultState(now = new Date()) {
    const today = todayKey(now);
    const habits = [
      { id: "h_read", name: "Read 20 minutes", type: "duration", schedule: "daily", category: "Learning", target: 20, unit: "minutes", graceDays: 1, cue: "After dinner", reminderTime: "20:30", startDate: addDays(today, -13), sortOrder: 0, createdAt: now.getTime() },
      { id: "h_walk", name: "Walk 8000 steps", type: "count", schedule: "weekdays", weekdays: [1, 2, 3, 4, 5], category: "Fitness", target: 8000, unit: "steps", graceDays: 1, cue: "After lunch", reminderTime: "13:00", startDate: addDays(today, -13), sortOrder: 1, createdAt: now.getTime() },
      { id: "h_meditate", name: "Meditate", type: "binary", schedule: "weekly", weeklyTarget: 3, category: "Mind", graceDays: 2, cue: "After waking up", reminderTime: "07:30", startDate: addDays(today, -13), sortOrder: 2, createdAt: now.getTime() }
    ];
    // Deterministic sample history so first launch shows real streaks/charts.
    const checkins = { h_read: {}, h_walk: {}, h_meditate: {} };
    for (let i = 13; i >= 1; i--) {
      const k = addDays(today, -i);
      if (i !== 5) checkins.h_read[k] = { status: "done", value: 20 + (i % 4) * 5, note: "", updatedAt: now.getTime() };
      else checkins.h_read[k] = { status: "rest", value: 0, note: "Planned rest", updatedAt: now.getTime() };
      if ([1, 2, 3, 4, 5].includes(weekday(k)) && i !== 3)
        checkins.h_walk[k] = { status: "done", value: 8000 + (i % 5) * 400, note: "", updatedAt: now.getTime() };
      if (i % 2 === 0) checkins.h_meditate[k] = { status: "done", value: 1, note: "", updatedAt: now.getTime() };
    }
    return normalizeState({
      version: VERSION, habits, checkins,
      goals: [{ id: "g_read30", title: "Reach a 30-day reading streak", habitId: "h_read", metric: "streak", target: 30, deadline: addDays(today, 45), createdAt: now.getTime() }],
      settings: { weekStartsOn: 1, notifications: false, sound: false, confirmDelete: true, showArchived: false, onboarded: false }
    });
  }

  function normalizeState(raw, options = {}) {
    // keepFutureDailyNotes: the live store (load/save/merge/undo/export)
    // must never re-apply the future cutoff to notes already stored: a
    // note written today east of the date line is "future" after flying
    // west or a clock rollback, and re-normalizing deleted it. The
    // cutoff applies at creation (editor refuses future days) and at
    // import (parseImport uses the default), like check-ins survive.
    const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const seen = new Set();
    /* Filter-then-cap: invalid rows must not consume the habit/goal budget
       and push valid records out of a restore. */
    const habits = [];
    for (const rawHabit of Array.isArray(src.habits) ? src.habits : []) {
      if (habits.length >= LIMITS.habits) break;
      const cleanHabit = normalizeHabit(rawHabit, seen);
      if (cleanHabit) habits.push(cleanHabit);
    }
    habits.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt);
    const habitIds = new Set(habits.map((h) => h.id));
    // Cue chains must point at a real other habit and never cycle
    // (A after B after A would prompt forever); break the link that
    // closes a cycle, keeping the rest of the chain.
    for (const h of habits) if (!habitIds.has(h.cueAfterHabitId)) h.cueAfterHabitId = "";
    for (const h of habits) {
      const seenChain = new Set([h.id]);
      let cur = h;
      while (cur.cueAfterHabitId) {
        if (seenChain.has(cur.cueAfterHabitId)) { cur.cueAfterHabitId = ""; break; }
        seenChain.add(cur.cueAfterHabitId);
        cur = habits.find((x) => x.id === cur.cueAfterHabitId);
      }
    }
    const goalSeen = new Set();
    const goals = [];
    for (const rawGoal of Array.isArray(src.goals) ? src.goals : []) {
      if (goals.length >= LIMITS.goals) break;
      const cleanGoal = normalizeGoal(rawGoal, goalSeen, habitIds, options.dropDanglingGoals);
      if (cleanGoal) goals.push(cleanGoal);
    }
    const s = src.settings && typeof src.settings === "object" ? src.settings : {};
    const dailyNotes = {};
    const dailyNoteUpdatedAt = {};
    if (src.dailyNotes && typeof src.dailyNotes === "object" && !Array.isArray(src.dailyNotes)) {
      const today = todayKey();
      const noteEntries = Object.keys(src.dailyNotes)
        .filter((k) => isDateKey(k) && (options.keepFutureDailyNotes || k <= today)).sort()
        .map((k) => [k, str(src.dailyNotes[k], LIMITS.dailyNote)]).filter(([, text]) => text);
      const rawTs = src.dailyNoteUpdatedAt && typeof src.dailyNoteUpdatedAt === "object" &&
        !Array.isArray(src.dailyNoteUpdatedAt) ? src.dailyNoteUpdatedAt : {};
      for (const [k, text] of noteEntries.slice(-LIMITS.dailyNotes)) {
        dailyNotes[k] = text;
        const ts = Number(rawTs[k]);
        if (Number.isFinite(ts) && ts > 0) dailyNoteUpdatedAt[k] = ts;
      }
    }
    return {
      version: VERSION, habits, goals, dailyNotes, dailyNoteUpdatedAt,
      pro: normalizePro(src.pro),
      checkins: normalizeCheckins(src.checkins, habitIds),
      settings: {
        weekStartsOn: s.weekStartsOn === 0 ? 0 : 1,
        notifications: bool(s.notifications),
        sound: bool(s.sound),
        confirmDelete: s.confirmDelete !== false,
        showArchived: bool(s.showArchived),
        onboarded: bool(s.onboarded)
      }
    };
  }

  /* ---------- Schedule & completion ---------- */
  function isScheduled(habit, key) {
    if (key < habit.startDate) return false;
    switch (habit.schedule) {
      case "daily": return true;
      case "weekdays": return habit.weekdays.includes(weekday(key));
      case "interval": return ((diffDays(key, habit.anchorDate || habit.startDate) % habit.intervalDays) + habit.intervalDays) % habit.intervalDays === 0;
      case "weekly": return true; // any day counts toward the weekly target
      default: return true;
    }
  }
  function isDone(habit, entry) {
    if (!entry) return false;
    if (entry.status === "done") return habit.type === "binary" || habit.type === "avoid" || entry.value >= habit.target;
    return false;
  }
  function progress(habit, entry) {
    if (!entry) return 0;
    if (entry.status === "rest" || entry.status === "skip") return 0;
    if (habit.type === "binary" || habit.type === "avoid") return entry.status === "done" ? 1 : 0;
    return Math.min(1, entry.value / habit.target);
  }

  /* Streak: walks scheduled days backwards. Rest/skip days and up to
     graceDays consecutive missed scheduled days do not break the chain;
     grace days themselves do not add to the count. Today, if not yet
     done, never breaks a streak. Weekly habits count completed weeks. */
  function streakInfo(habit, days, today = todayKey(), weekStartsOn = 1, options = {}) {
    days = days || {};
    if (habit.schedule === "weekly") return weeklyStreak(habit, days, today, weekStartsOn, options);
    let current = 0, graceLeft = habit.graceDays, graceUsed = 0, pendingGrace = 0;
    for (let k = today; k >= habit.startDate && diffDays(today, k) <= 3650; k = addDays(k, -1)) {
      if (!isScheduled(habit, k)) continue;
      const entry = days[k];
      if (entry && (entry.status === "rest" || entry.status === "skip")) continue;
      if (isDone(habit, entry)) {
        current++; graceLeft = habit.graceDays;
        graceUsed += pendingGrace; pendingGrace = 0;
        continue;
      } // grace covers consecutive misses; a completion replenishes it
      if (k === today) continue; // day not over yet
      // Today may still be pending, so grace can bridge yesterday's miss
      // to an older completion even before current becomes non-zero. It
      // only counts as used once that older completion is actually found.
      if (graceLeft > 0) { graceLeft--; pendingGrace++; continue; }
      break;
    }
    // Goals only need the current streak; scanning the full history for
    // the best streak per goal froze the Goals view at the data caps.
    if (options.currentOnly)
      return { current, best: current, graceUsed, atRisk: current > 0 && !isDone(habit, days[today]) && isScheduled(habit, today) };
    // Best streak over full history (grace applies the same way).
    let best = 0, run = 0, grace = habit.graceDays;
    const end = today;
    // Bound the scan like the current-streak walk: check-ins are capped at
    // 3650 per habit, so an ancient startDate must not freeze rendering.
    const bestFrom = diffDays(today, habit.startDate) > 3650 ? addDays(today, -3650) : habit.startDate;
    for (let k = bestFrom; k <= end; k = addDays(k, 1)) {
      if (!isScheduled(habit, k)) continue;
      const entry = days[k];
      if (entry && (entry.status === "rest" || entry.status === "skip")) continue;
      if (isDone(habit, entry)) { run++; grace = habit.graceDays; best = Math.max(best, run); }
      else if (k === today) { /* pending */ }
      else if (grace > 0 && run > 0) { grace--; }
      else { run = 0; grace = habit.graceDays; }
    }
    return { current, best: Math.max(best, current), graceUsed, atRisk: current > 0 && !isDone(habit, days[today]) && isScheduled(habit, today) };
  }
  function weeklyStreak(habit, days, today, weekStartsOn = 1, options = {}) {
    const weekDone = (start) => {
      let n = 0;
      for (let i = 0; i < 7; i++) {
        const k = addDays(start, i);
        // Imported future / pre-start entries never count (stats already
        // guards them; weekly paths must agree or targets look met early).
        if (k > today || k < habit.startDate) continue;
        if (isDone(habit, days[k])) n++;
      }
      return n;
    };
    let current = 0;
    let cursor = weekStartKey(today, weekStartsOn);
    if (weekDone(cursor) >= habit.weeklyTarget) current++;
    cursor = addDays(cursor, -7);
    // Weekly habits are judged by the week, so grace forgives that many
    // consecutive missed weeks (not a flat cap of one), replenished by a
    // completed week — the same rule daily habits apply per scheduled day.
    let graceLeft = habit.graceDays, graceUsed = 0, pendingGrace = 0;
    while (cursor >= weekStartKey(habit.startDate, weekStartsOn) && diffDays(today, cursor) <= 3650) {
      if (weekDone(cursor) >= habit.weeklyTarget) {
        current++; graceLeft = habit.graceDays;
        graceUsed += pendingGrace; pendingGrace = 0;
      }
      else if (graceLeft > 0) { graceLeft--; pendingGrace++; }
      else break;
      cursor = addDays(cursor, -7);
    }
    if (options.currentOnly) {
      const thisWeekOnly = weekDone(weekStartKey(today, weekStartsOn));
      return { current, best: current, graceUsed, atRisk: thisWeekOnly < habit.weeklyTarget, weekProgress: thisWeekOnly, weekTarget: habit.weeklyTarget, unit: "weeks" };
    }
    let best = current, run = 0, bestGrace = habit.graceDays;
    const bestFromW = diffDays(today, habit.startDate) > 3650 ? addDays(today, -3650) : habit.startDate;
    for (let w = weekStartKey(bestFromW, weekStartsOn); w <= weekStartKey(today, weekStartsOn); w = addDays(w, 7)) {
      if (weekDone(w) >= habit.weeklyTarget) { run++; bestGrace = habit.graceDays; best = Math.max(best, run); }
      else if (w === weekStartKey(today, weekStartsOn)) { /* current week pending */ }
      else if (bestGrace > 0 && run > 0) bestGrace--;
      else { run = 0; bestGrace = habit.graceDays; }
    }
    const thisWeek = weekDone(weekStartKey(today, weekStartsOn));
    return { current, best, graceUsed, atRisk: thisWeek < habit.weeklyTarget, weekProgress: thisWeek, weekTarget: habit.weeklyTarget, unit: "weeks" };
  }

  function weekProgress(habit, days, today = todayKey(), weekStartsOn = 1) {
    days = days || {};
    const start = weekStartKey(today, weekStartsOn);
    let done = 0;
    for (let i = 0; i < 7; i++) {
      const k = addDays(start, i);
      if (k > today || k < habit.startDate) continue;
      if (isDone(habit, days[k])) done++;
    }
    return { done, target: habit.weeklyTarget, met: done >= habit.weeklyTarget, weekStart: start };
  }

  /* Habit strength 0-100: exponential approach on done days, gentle decay
     on missed scheduled days (a single miss never zeroes progress). */
  function strength(habit, days, today = todayKey(), weekStartsOn = 1) {
    days = days || {};
    if (habit.schedule === "weekly") {
      // Judge whole weeks, not individual days: days off inside a week are
      // part of the plan, not misses.
      let score = 0;
      const thisWeek = weekStartKey(today, weekStartsOn);
      const from = diffDays(today, habit.startDate) > 364 ? weekStartKey(addDays(today, -364), weekStartsOn) : weekStartKey(habit.startDate, weekStartsOn);
      for (let w = from; w <= thisWeek; w = addDays(w, 7)) {
        let done = 0;
        for (let i = 0; i < 7; i++) {
          const k = addDays(w, i);
          if (k > today || k < habit.startDate) continue;
          if (isDone(habit, days[k])) done++;
        }
        const ratio = Math.min(1, done / habit.weeklyTarget);
        if (ratio > 0) score += (100 - score) * 0.18 * ratio;
        else if (w !== thisWeek) score *= 0.9;
      }
      return Math.round(Math.min(100, score));
    }
    let score = 0;
    const from = diffDays(today, habit.startDate) > 365 ? addDays(today, -365) : habit.startDate;
    for (let k = from; k <= today; k = addDays(k, 1)) {
      if (!isScheduled(habit, k)) continue;
      const entry = days[k];
      if (entry && (entry.status === "rest" || entry.status === "skip")) continue;
      if (isDone(habit, entry)) score += (100 - score) * 0.08;
      else if (k !== today) score *= 0.96;
    }
    return Math.round(Math.min(100, score));
  }

  /* Completion rate over the last n days. Shared by stats() and goals,
     so a goal never pays for a full stats() computation. */
  function windowRate(habit, days, today, n) {
    days = days || {};
    const pct = (done, due) => !due ? 0 : done >= due ? 100 : Math.min(99, Math.round((done / due) * 100));
    if (habit.schedule === "weekly") {
      // Expected completions in the window, not calendar days: a perfect
      // 3x/week habit is 100%, not 43%.
      let eligible = 0, done = 0;
      for (const k of dateRange(today, n)) {
        if (k < habit.startDate) continue;
        // Rest/skip days are excluded from rates (guide), so they do
        // not raise the expected completions for weekly habits either.
        const e = days[k];
        if (e && (e.status === "rest" || e.status === "skip")) continue;
        eligible++; if (isDone(habit, e)) done++;
      }
      return pct(done, habit.weeklyTarget * eligible / 7);
    }
    let due = 0, done = 0;
    for (const k of dateRange(today, n)) {
      if (k < habit.startDate || !isScheduled(habit, k)) continue;
      const e = days[k];
      if (e && (e.status === "rest" || e.status === "skip")) continue;
      if (k === today && !isDone(habit, e)) continue;
      due++; if (isDone(habit, e)) done++;
    }
    return pct(done, due);
  }

  function stats(habit, days, today = todayKey(), weekStartsOn = 1) {
    days = days || {};
    let totalDone = 0, totalValue = 0, restDays = 0;
    const byWeekday = Array.from({ length: 7 }, () => ({ due: 0, done: 0 }));
    for (const [k, e] of Object.entries(days)) {
      if (k > today || k < habit.startDate) continue; // future/foreign entries never inflate stats
      if (e.status === "rest" || e.status === "skip") restDays++;
      else totalValue += e.value || 0; // total logged, including partial days
      if (isDone(habit, e)) totalDone++;
    }
    for (const k of dateRange(today, 182)) {
      if (k < habit.startDate || !isScheduled(habit, k)) continue;
      const e = days[k];
      if (e && (e.status === "rest" || e.status === "skip")) continue;
      if (k === today && !isDone(habit, e)) continue;
      const w = byWeekday[weekday(k)]; w.due++; if (isDone(habit, e)) w.done++;
    }
    const streak = streakInfo(habit, days, today, weekStartsOn);
    const nextMilestone = MILESTONES.find((m) => m > streak.current) || null;
    return {
      streak, strength: strength(habit, days, today, weekStartsOn),
      rate7: windowRate(habit, days, today, 7), rate30: windowRate(habit, days, today, 30), rate90: windowRate(habit, days, today, 90),
      totalDone, totalValue, restDays, byWeekday,
      nextMilestone,
      milestoneProgress: nextMilestone ? Math.min(1, streak.current / nextMilestone) : 1
    };
  }

  function heatmap(habit, days, today = todayKey(), weeks = 26, weekStartsOn = 1) {
    days = days || {};
    const endWeek = weekStartKey(today, weekStartsOn);
    const cols = [];
    for (let w = weeks - 1; w >= 0; w--) {
      const col = [];
      for (let d = 0; d < 7; d++) {
        const k = addDays(endWeek, -w * 7 + d);
        const e = days[k];
        let level = 0;
        if (k > today || k < habit.startDate) level = -1;
        else if (e && (e.status === "rest" || e.status === "skip")) level = 5;
        else if (isDone(habit, e)) level = 4;
        else if (e && progress(habit, e) > 0) level = progress(habit, e) >= 0.5 ? 3 : 2;
        else if (habit.schedule !== "weekly" && isScheduled(habit, k)) level = 1; // weekly: any day may count, none is a miss
        col.push({ key: k, level });
      }
      cols.push(col);
    }
    return cols;
  }

  /* One goal metric for one habit, computed directly: current streak
     only (no best-streak history scan), a done count, or the 30-day
     window. Full stats() also computes strength, three windows,
     weekday buckets and the best streak, which no goal displays;
     running it per goal (and per habit for "All habits" goals) froze
     the Goals view for tens of seconds at the 200-habit / 100-goal /
     3650-check-in caps. */
  function goalMetricValue(habit, days, metric, today, weekStartsOn) {
    days = days || {};
    if (metric === "streak")
      return streakInfo(habit, days, today, weekStartsOn, { currentOnly: true }).current;
    if (metric === "total") {
      let total = 0;
      for (const [k, e] of Object.entries(days)) {
        if (k > today || k < habit.startDate) continue;
        if (isDone(habit, e)) total++;
      }
      return total;
    }
    return windowRate(habit, days, today, 30);
  }

  /* cache (optional Map, one per render): goals sharing a habit and
     metric, and every "All habits" goal of the same metric, reuse one
     computation instead of rescanning every habit per goal. */
  function goalProgress(goal, state, today = todayKey(), cache = null) {
    const weekStartsOn = state.settings && state.settings.weekStartsOn;
    const habit = state.habits.find((h) => h.id === goal.habitId);
    const metric = goal.metric === "streak" || goal.metric === "total" ? goal.metric : "rate30";
    const key = (habit ? habit.id : "") + "|" + metric;
    let value;
    if (cache && cache.has(key)) value = cache.get(key);
    else if (habit) {
      value = goalMetricValue(habit, state.checkins[habit.id] || {}, metric, today, weekStartsOn);
    } else {
      // "All habits" goals: best current streak, every completion, or the
      // average 30-day rate across active habits.
      const active = state.habits.filter((h) => !h.archived);
      const values = active.map((h) => goalMetricValue(h, state.checkins[h.id] || {}, metric, today, weekStartsOn));
      if (metric === "total") value = values.reduce((sum, v) => sum + v, 0);
      else if (metric === "rate30") value = values.length ? Math.round(values.reduce((sum, v) => sum + v, 0) / values.length) : 0;
      else value = values.reduce((m, v) => Math.max(m, v), 0);
    }
    if (cache) cache.set(key, value);
    return { value, ratio: Math.min(1, value / goal.target), complete: value >= goal.target };
  }

  function dueToday(state, today = todayKey()) {
    return state.habits.filter((h) => !h.archived && isScheduled(h, today));
  }
  function todaySummary(state, today = todayKey()) {
    const due = dueToday(state, today);
    let done = 0, rest = 0, satisfied = 0;
    for (const h of due) {
      const e = (state.checkins[h.id] || {})[today];
      if (isDone(h, e)) done++;
      else if (e && (e.status === "rest" || e.status === "skip")) rest++;
      else if (h.schedule === "weekly" && weekProgress(h, state.checkins[h.id] || {}, today, state.settings && state.settings.weekStartsOn).met) satisfied++;
    }
    const counted = due.length - rest - satisfied;
    return { due: due.length, done, rest, satisfied, counted, ratio: counted ? done / counted : 1 };
  }

  /* Pro extra: cross-habit insights. Pure and derived only from data the
     free tier already shows per habit; nothing free is withheld here. */
  function advancedInsights(state, today = todayKey()) {
    const active = (state.habits || []).filter((h) => !h.archived);
    if (!active.length) return null;
    const perHabit = active.map((h) => ({ habit: h, st: stats(h, state.checkins[h.id] || {}, today, state.settings && state.settings.weekStartsOn) }));
    const weekdayTotals = Array.from({ length: 7 }, () => ({ due: 0, done: 0 }));
    for (const { habit, st } of perHabit) {
      if (habit.schedule === "weekly") continue; // no fixed due weekdays
      st.byWeekday.forEach((w, d) => { weekdayTotals[d].due += w.due; weekdayTotals[d].done += w.done; });
    }
    let bestWeekday = -1, bestWeekdayRate = -1;
    weekdayTotals.forEach((w, d) => {
      if (!w.due) return;
      const rate = w.done >= w.due ? 100 : Math.min(99, Math.round((w.done / w.due) * 100));
      if (rate > bestWeekdayRate) { bestWeekdayRate = rate; bestWeekday = d; }
    });
    const mostConsistent = perHabit.reduce((best, cur) =>
      !best || cur.st.rate90 > best.st.rate90 ? cur : best, null);
    // Weekly streaks count weeks, not days: report the unit of the
    // habit holding the longest streak so labels never mix them.
    const longest = perHabit.reduce((best, cur) =>
      !best || cur.st.streak.current > best.st.streak.current ? cur : best, null);
    return {
      habitCount: active.length,
      totalCompletions: perHabit.reduce((sum, x) => sum + x.st.totalDone, 0),
      longestCurrentStreak: longest ? longest.st.streak.current : 0,
      longestCurrentStreakUnit: longest && longest.habit.schedule === "weekly" ? "weeks" : "days",
      averageStrength: Math.round(perHabit.reduce((sum, x) => sum + x.st.strength, 0) / perHabit.length),
      averageRate30: Math.round(perHabit.reduce((sum, x) => sum + x.st.rate30, 0) / perHabit.length),
      bestWeekday, bestWeekdayRate: Math.max(0, bestWeekdayRate),
      mostConsistentHabit: mostConsistent ? mostConsistent.habit.name : "",
      mostConsistentRate90: mostConsistent ? mostConsistent.st.rate90 : 0
    };
  }

  /* ---------- Import / export ---------- */
  /* Compact check-in rows keep years of history inside local-storage quota
     and make every export re-importable: [dayNumber, code, value?, note?,
     updatedAt?] with trailing defaults and empty notes omitted (a numeric
     fourth field is updatedAt). Legacy object-form
     check-ins still import. */
  function compactCheckins(checkins) {
    const out = Object.create(null);
    const code = { done: "d", partial: "p", rest: "r", skip: "s" };
    for (const [id, days] of Object.entries(checkins)) {
      out[id] = Object.keys(days).sort().map((k) => {
        const e = days[k];
        const row = [keyToDays(k), code[e.status] || "d"];
        const defaultValue = e.status === "done" ? 1 : 0;
        if (e.value !== defaultValue || e.note || e.updatedAt) row.push(e.value);
        // Omit the empty-note placeholder: at the 200 x 3650 cap it cost
        // ~2 MB and pushed HabitForge's own backup past the 20 MB import
        // limit. The parser tells note (string) from updatedAt (number).
        if (e.note) row.push(e.note);
        if (e.updatedAt) row.push(Math.floor(e.updatedAt / 1000)); // epoch seconds
        return row;
      });
    }
    return out;
  }
  function serializeState(state, trusted = false) {
    // trusted: caller guarantees an already-normalized state (the app's own
    // state on every save); skipping re-normalization keeps saving fast
    // with years of history. Untrusted input must use the default.
    const clean = trusted ? state : normalizeState(state);
    return JSON.stringify({ ...clean, checkins: compactCheckins(clean.checkins) });
  }
  function deserializeState(text) {
    const parsed = JSON.parse(text);
    // Valid JSON with the wrong shape is still damaged data: throw so the
    // caller quarantines the original instead of normalizing it to an
    // empty state and overwriting the only copy on the next save.
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
        !Array.isArray(parsed.habits))
      throw new Error("Stored data has an unrecognized shape.");
    // Downgrade guard: data written by a newer HabitForge must not be
    // normalized by this older build (unknown fields would be stripped
    // and the next save would overwrite the only copy). Throwing routes
    // it to the caller's quarantine/download path instead.
    if (Number(parsed.version) > VERSION)
      throw new Error("Stored data was written by a newer HabitForge version. Update HabitForge to open it.");
    return normalizeState(parsed, { keepFutureDailyNotes: true });
  }
  function exportState(state) {
    const clean = normalizeState(state, { keepFutureDailyNotes: true });
    // Backups never carry the Pro license, so a shared backup cannot
    // transfer it. Re-enter the key after restoring on a new device.
    clean.pro = freePro();
    clean.checkins = compactCheckins(clean.checkins);
    return { app: "HabitForge", kind: "habitforge-backup", version: VERSION, exportedAt: new Date().toISOString(), data: clean };
  }
  function parseImport(text, options = {}) {
    if (typeof text !== "string" || !text.trim()) throw new Error("The selected file is empty.");
    if (new TextEncoder().encode(text).length > LIMITS.importBytes) throw new Error("The backup file is too large (20 MB limit).");
    let parsed;
    try { parsed = JSON.parse(text); } catch { throw new Error("The selected file is not valid JSON."); }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("The backup format is not recognized.");
    const data = parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;
    if (Number(parsed.version) > VERSION || Number(data.version) > VERSION)
      throw new Error("This backup was made by a newer HabitForge version. Update HabitForge, then import again.");
    if (!Array.isArray(data.habits)) throw new Error("The backup does not contain habits.");
    // keepFutureDailyNotes is only for restoring this device's own
    // pre-import snapshot (undoLastImport): those notes were already
    // stored here, so the import future cutoff must not delete them.
    // A foreign backup file never sets it and still drops future notes.
    const state = normalizeState(data, { dropDanglingGoals: true,
      keepFutureDailyNotes: !!options.keepFutureDailyNotes });
    if (!state.habits.length && !options.allowEmpty) throw new Error("No valid habits were found in the backup.");
    state.pro = freePro(); // a backup can never import someone else's license
    /* Informational only (non-enumerable, never serialized): records that
       were invalid or over a limit, so the preview can warn instead of
       truncating a restore silently. */
    const rawCheckins = data.checkins && typeof data.checkins === "object"
      ? Object.values(data.checkins).reduce((n, d) => n + (Array.isArray(d) ? d.length
          : d && typeof d === "object" ? Object.keys(d).length : 0), 0) : 0;
    const keptCheckins = Object.values(state.checkins)
      .reduce((n, d) => n + Object.keys(d).length, 0);
    Object.defineProperty(state, "importMeta", { value: {
      droppedCheckins: Math.max(0, rawCheckins - keptCheckins),
      rawHabits: data.habits.length,
      droppedHabits: Math.max(0, data.habits.length - state.habits.length),
      rawGoals: Array.isArray(data.goals) ? data.goals.length : 0,
      droppedGoals: Math.max(0, (Array.isArray(data.goals) ? data.goals.length : 0) - state.goals.length)
    } });
    return state;
  }
  function importSummary(state) {
    // Already-parsed imports had future notes dropped in parseImport;
    // keeping here only protects the current device's stored notes.
    const clean = normalizeState(state, { keepFutureDailyNotes: true });
    let checkins = 0, earliest = "", latest = "";
    for (const days of Object.values(clean.checkins))
      for (const k of Object.keys(days)) {
        checkins++;
        if (!earliest || k < earliest) earliest = k;
        if (!latest || k > latest) latest = k;
      }
    return { habits: clean.habits.length, goals: clean.goals.length, checkins,
      dailyNotes: Object.keys(clean.dailyNotes).length, earliest, latest };
  }
  /* Merge a backup into current data instead of replacing it: existing habit
     settings and goals are kept, new habits/goals are added, and for the
     same habit+day the entry with the newer updatedAt wins. Settings and
     the Pro license always stay with the current device. */
  function mergeStates(current, imported) {
    const cur = normalizeState(current, { keepFutureDailyNotes: true }), imp = normalizeState(imported);
    const habitIds = new Set(cur.habits.map((h) => h.id));
    const habits = [...cur.habits, ...imp.habits.filter((h) => !habitIds.has(h.id))];
    const checkins = Object.create(null);
    for (const src of [imp.checkins, cur.checkins])
      for (const [id, days] of Object.entries(src)) {
        checkins[id] = checkins[id] || {};
        for (const [k, e] of Object.entries(days)) {
          const existing = checkins[id][k];
          if (!existing || (e.updatedAt || 0) >= (existing.updatedAt || 0)) checkins[id][k] = e;
        }
      }
    const goalIds = new Set(cur.goals.map((g) => g.id));
    // Daily notes: the newer edit wins (dailyNoteUpdatedAt), like
    // check-ins; ties and legacy notes without a timestamp keep current.
    const dailyNotes = {}, dailyNoteUpdatedAt = {};
    for (const k of new Set([...Object.keys(imp.dailyNotes), ...Object.keys(cur.dailyNotes)])) {
      const impTs = imp.dailyNoteUpdatedAt[k] || 0, curTs = cur.dailyNoteUpdatedAt[k] || 0;
      const fromImp = imp.dailyNotes[k] !== undefined &&
        (cur.dailyNotes[k] === undefined || impTs > curTs);
      dailyNotes[k] = fromImp ? imp.dailyNotes[k] : cur.dailyNotes[k];
      const ts = fromImp ? impTs : curTs;
      if (ts) dailyNoteUpdatedAt[k] = ts;
    }
    // Goals linked to a habit the cap drops are dropped too (counted in
    // mergeMeta.droppedGoals), never silently retargeted to "All habits"
    // -- the same rule as deleting a habit. Kept habits are the first
    // LIMITS.habits in merge order, exactly what normalizeState keeps.
    const keptHabitIds = new Set(habits.slice(0, LIMITS.habits).map((h) => h.id));
    const mergedGoals = [...cur.goals, ...imp.goals.filter((g) => !goalIds.has(g.id))]
      .filter((g) => !g.habitId || keptHabitIds.has(g.habitId));
    const merged = normalizeState({
      habits, checkins, dailyNotes, dailyNoteUpdatedAt,
      goals: mergedGoals,
      settings: cur.settings, pro: cur.pro
    }, { keepFutureDailyNotes: true });
    const mergedIds = new Set(merged.habits.map((h) => h.id));
    const mergedGoalIds = new Set(merged.goals.map((g) => g.id));
    const keptCheckins = Object.values(merged.checkins)
      .reduce((n, d) => n + Object.keys(d).length, 0);
    const unionCheckins = Object.values(checkins)
      .reduce((n, d) => n + Object.keys(d).length, 0);
    Object.defineProperty(merged, "mergeMeta", { value: {
      droppedHabits: imp.habits.filter((h) => !habitIds.has(h.id) && !mergedIds.has(h.id)).length,
      droppedGoals: imp.goals.filter((g) => !goalIds.has(g.id) && !mergedGoalIds.has(g.id)).length,
      // e.g. merging past the 3650-per-habit cap drops the oldest entries;
      // that must be reported, never silent.
      droppedCheckins: Math.max(0, unionCheckins - keptCheckins)
    } });
    return merged;
  }
  /* Check-in equality at storage precision: in-memory updatedAt carries
     milliseconds (setCheckin stamps Date.now()) but compact storage
     truncates it to whole seconds, so a baseline/external entry rebuilt
     from storage differs from the untouched local entry by <1s. Comparing
     raw JSON treated that as a local edit and resurrected check-ins the
     other tab had deleted. Status/value/note still compare exactly, so a
     real same-second edit is still detected. */
  const sameCheckin = (a, b) => a === undefined || b === undefined ? a === b
    : a.status === b.status && a.value === b.value && a.note === b.note &&
      Math.floor((a.updatedAt || 0) / 1000) === Math.floor((b.updatedAt || 0) / 1000);
  /* Three-way multi-tab merge: baseline is the last state both tabs
     shared. A deletion on either side stays deleted when the other side
     left that record untouched (the old union merge resurrected it);
     a record edited on one side and deleted on the other survives with
     the edit, so nothing is silently lost. Local settings/Pro win. */
  function mergeExternal(baseline, current, external) {
    const keep = { keepFutureDailyNotes: true };
    const base = normalizeState(baseline, keep), cur = normalizeState(current, keep), ext = normalizeState(external, keep);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const pick = (b, c, e, eq = same) => {
      if (eq(c, e)) return c;
      if (eq(c, b)) return e; // only external changed (incl. deletion)
      if (eq(e, b)) return c; // only local changed (incl. deletion)
      if (c === undefined) return e; // deleted locally, edited externally
      if (e === undefined) return c; // deleted externally, edited locally
      return c; // both edited: local definition wins
    };
    const mergeList = (baseList, curList, extList) => {
      const byId = (list) => new Map(list.map((x) => [x.id, x]));
      const bM = byId(baseList), cM = byId(curList), eM = byId(extList), out = [];
      for (const id of new Set([...bM.keys(), ...cM.keys(), ...eM.keys()])) {
        const v = pick(bM.get(id), cM.get(id), eM.get(id));
        if (v !== undefined) out.push(v);
      }
      return out;
    };
    const checkins = Object.create(null);
    const habitIds = new Set([...Object.keys(base.checkins), ...Object.keys(cur.checkins), ...Object.keys(ext.checkins)]);
    for (const id of habitIds) {
      const bD = base.checkins[id] || {}, cD = cur.checkins[id] || {}, eD = ext.checkins[id] || {};
      for (const k of new Set([...Object.keys(bD), ...Object.keys(cD), ...Object.keys(eD)])) {
        let v;
        if (cD[k] && eD[k] && !sameCheckin(cD[k], eD[k]) && !sameCheckin(cD[k], bD[k]) && !sameCheckin(eD[k], bD[k]))
          // Both edited: newer wins, compared at the same whole-second
          // storage precision (a same-second tie keeps local, as before).
          v = Math.floor((eD[k].updatedAt || 0) / 1000) >
              Math.floor((cD[k].updatedAt || 0) / 1000) ? eD[k] : cD[k];
        else v = pick(bD[k], cD[k], eD[k], sameCheckin);
        if (v !== undefined) { checkins[id] = checkins[id] || {}; checkins[id][k] = v; }
      }
    }
    const dailyNotes = {}, dailyNoteUpdatedAt = {};
    for (const k of new Set([...Object.keys(base.dailyNotes), ...Object.keys(cur.dailyNotes), ...Object.keys(ext.dailyNotes)])) {
      let v, ts;
      if (cur.dailyNotes[k] !== undefined && ext.dailyNotes[k] !== undefined &&
          cur.dailyNotes[k] !== ext.dailyNotes[k] &&
          cur.dailyNotes[k] !== base.dailyNotes[k] && ext.dailyNotes[k] !== base.dailyNotes[k]) {
        // Both tabs edited the same note: newer edit wins.
        const curTs = cur.dailyNoteUpdatedAt[k] || 0, extTs = ext.dailyNoteUpdatedAt[k] || 0;
        v = extTs > curTs ? ext.dailyNotes[k] : cur.dailyNotes[k];
        ts = extTs > curTs ? extTs : curTs;
      } else {
        v = pick(base.dailyNotes[k], cur.dailyNotes[k], ext.dailyNotes[k]);
        ts = v === ext.dailyNotes[k] && v !== cur.dailyNotes[k] ? ext.dailyNoteUpdatedAt[k]
          : v === cur.dailyNotes[k] ? cur.dailyNoteUpdatedAt[k] : base.dailyNoteUpdatedAt[k];
      }
      if (v !== undefined) { dailyNotes[k] = v; if (ts) dailyNoteUpdatedAt[k] = ts; }
    }
    return normalizeState({
      habits: mergeList(base.habits, cur.habits, ext.habits), checkins, dailyNotes, dailyNoteUpdatedAt,
      goals: mergeList(base.goals, cur.goals, ext.goals),
      settings: cur.settings, pro: cur.pro
    }, keep);
  }
  /* Undo a destructive action without deleting edits made while the Undo
     toast was visible: start from the pre-action snapshot and re-apply
     only the diff between the post-action state and the current state. */
  function undoSnapshot(snapshot, after, current) {
    const keep = { keepFutureDailyNotes: true };
    const snap = normalizeState(snapshot, keep), post = normalizeState(after, keep), cur = normalizeState(current, keep);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const byId = (list) => new Map(list.map((x) => [x.id, x]));
    const mergeList = (snapList, postList, curList) => {
      const postById = byId(postList), curById = byId(curList);
      const out = [];
      for (const item of snapList) {
        if (postById.has(item.id) && !curById.has(item.id)) continue; // deleted meanwhile
        const curItem = curById.get(item.id);
        out.push(curItem && postById.has(item.id) && !same(curItem, postById.get(item.id)) ? curItem : item);
      }
      for (const item of curList)
        if (!postById.has(item.id) && !snapList.some((x) => x.id === item.id)) out.push(item); // created meanwhile
      return out;
    };
    const habits = mergeList(snap.habits, post.habits, cur.habits);
    // Null-prototype clone: a plain JSON clone would let an id like
    // "toString" resolve to the inherited function in the loop below.
    const checkins = Object.create(null);
    for (const [id, days] of Object.entries(snap.checkins))
      checkins[id] = JSON.parse(JSON.stringify(days));
    const habitIds = new Set([...Object.keys(post.checkins), ...Object.keys(cur.checkins)]);
    for (const id of habitIds) {
      const postDays = post.checkins[id] || {}, curDays = cur.checkins[id] || {};
      for (const k of new Set([...Object.keys(postDays), ...Object.keys(curDays)])) {
        // Storage-precision equality, as in mergeExternal: a current entry
        // rebuilt from storage (whole-second updatedAt) is not an interim
        // edit of the millisecond-stamped post-action entry.
        if (sameCheckin(postDays[k], curDays[k])) continue;
        checkins[id] = checkins[id] || {};
        if (curDays[k]) checkins[id][k] = curDays[k]; else delete checkins[id][k];
      }
    }
    const dailyNotes = { ...snap.dailyNotes };
    const dailyNoteUpdatedAt = { ...snap.dailyNoteUpdatedAt };
    for (const k of new Set([...Object.keys(post.dailyNotes), ...Object.keys(cur.dailyNotes)])) {
      if (post.dailyNotes[k] === cur.dailyNotes[k]) continue;
      if (cur.dailyNotes[k]) {
        dailyNotes[k] = cur.dailyNotes[k];
        if (cur.dailyNoteUpdatedAt[k]) dailyNoteUpdatedAt[k] = cur.dailyNoteUpdatedAt[k];
        else delete dailyNoteUpdatedAt[k];
      } else { delete dailyNotes[k]; delete dailyNoteUpdatedAt[k]; }
    }
    return normalizeState({
      habits, checkins, dailyNotes, dailyNoteUpdatedAt,
      goals: mergeList(snap.goals, post.goals, cur.goals),
      settings: same(post.settings, cur.settings) ? snap.settings : cur.settings,
      pro: same(post.pro, cur.pro) ? snap.pro : cur.pro
    }, keep);
  }
  const csvCell = (v) => {
    let text = String(v ?? "");
    // Spreadsheet formula injection, including after Unicode whitespace,
    // zero-width/bidi marks, or a BOM that a spreadsheet may strip.
    if (/^[\s\u0085\u200b-\u200f\u202a-\u202e\u2060\ufeff]*[=+\-@]/.test(text)) text = "'" + text;
    return `"${text.replace(/"/g, '""')}"`;
  };
  function exportCsv(state) {
    const clean = normalizeState(state, { keepFutureDailyNotes: true });
    const rows = [["habit", "category", "date", "status", "value", "unit", "note"]];
    for (const h of clean.habits) {
      const days = clean.checkins[h.id] || {};
      for (const k of Object.keys(days).sort()) {
        const e = days[k];
        rows.push([h.name, h.category, k, e.status, e.value, h.unit, e.note]);
      }
    }
    for (const k of Object.keys(clean.dailyNotes).sort())
      rows.push(["Daily note", "", k, "note", "", "", clean.dailyNotes[k]]);
    return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
  }

  /* ---------- Habit links (plain-language correlation, free) ----------
     For each pair of non-weekly habits, compare finished days in the
     window (today excluded: it is not over yet): how often habit B was
     done on days habit A was done, versus days A was not done. A pair
     needs enough days in both groups before it is shown, so a lucky
     week never reads as a pattern. This is a pattern in your own data,
     never proof that one habit causes the other, and the sentence says
     so. Weekly habits are excluded: a non-completion day is part of
     their plan, not a miss, so pairing them day-by-day would mislead. */
  function habitLinks(state, today = todayKey(), windowDays = 90) {
    const clean = state && Array.isArray(state.habits) ? state : { habits: [], checkins: {} };
    const active = clean.habits.filter((h) => !h.archived && h.schedule !== "weekly");
    const excludedWeekly = clean.habits.filter((h) => !h.archived && h.schedule === "weekly").length;
    const days = dateRange(addDays(today, -1), Math.max(14, Math.min(365, windowDays || 90)));
    // Per-habit day states once (1 done, 0 missed, -1 not eligible);
    // each unordered pair is scanned once and both directions derived.
    const dayStates = active.map((h) => days.map((k) => {
      if (k < h.startDate || !isScheduled(h, k)) return -1;
      const e = (clean.checkins[h.id] || {})[k];
      if (e && (e.status === "rest" || e.status === "skip")) return -1;
      return isDone(h, e) ? 1 : 0;
    }));
    const links = [];
    const consider = (a, b, eligible, aDone, bothDone, bDoneWhenAMissed) => {
      const aMissed = eligible - aDone;
      if (eligible < 14 || aDone < 5 || aMissed < 5) return;
      const rateWhenDone = Math.round((bothDone / aDone) * 100);
      const rateWhenMissed = Math.round((bDoneWhenAMissed / aMissed) * 100);
      const diff = rateWhenDone - rateWhenMissed;
      if (Math.abs(diff) < 15) return; // too weak to call a pattern
      const strengthLabel = Math.abs(diff) >= 40 ? "strong" : Math.abs(diff) >= 25 ? "clear" : "mild";
      links.push({ aId: a.id, bId: b.id, aName: a.name, bName: b.name, eligible,
        aDone, aMissed, bothDone, bDoneWhenAMissed, rateWhenDone, rateWhenMissed,
        diff, strengthLabel, direction: diff > 0 ? "together" : "apart", sentence: "" });
    };
    for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
      let eligible = 0, iDone = 0, jDone = 0, bothDone = 0;
      const si = dayStates[i], sj = dayStates[j];
      for (let d = 0; d < days.length; d++) {
        if (si[d] < 0 || sj[d] < 0) continue;
        eligible++;
        if (si[d] === 1) iDone++;
        if (sj[d] === 1) jDone++;
        if (si[d] === 1 && sj[d] === 1) bothDone++;
      }
      consider(active[i], active[j], eligible, iDone, bothDone, jDone - bothDone);
      consider(active[j], active[i], eligible, jDone, bothDone, iDone - bothDone);
    }
    // One direction per unordered pair (the larger sample), strongest first.
    const byPair = new Map();
    for (const l of links) {
      const key = [l.aId, l.bId].sort().join("|");
      const prev = byPair.get(key);
      if (!prev || Math.abs(l.diff) > Math.abs(prev.diff) ||
          (Math.abs(l.diff) === Math.abs(prev.diff) && l.eligible > prev.eligible))
        byPair.set(key, l);
    }
    const top = [...byPair.values()]
      .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff)).slice(0, 3);
    for (const l of top) {
      l.sentence = l.diff > 0
        ? `On days you did ${l.aName}, you also did ${l.bName} ${l.rateWhenDone}% of the time (${l.bothDone} of ${l.aDone} days), compared with ${l.rateWhenMissed}% on days you did not do ${l.aName} (${l.bDoneWhenAMissed} of ${l.aMissed} days). That is a ${l.strengthLabel} link in the last ${days.length} finished days — a pattern to notice, not proof that one causes the other.`
        : `On days you did ${l.aName}, you did ${l.bName} only ${l.rateWhenDone}% of the time (${l.bothDone} of ${l.aDone} days), compared with ${l.rateWhenMissed}% on days you did not do ${l.aName} (${l.bDoneWhenAMissed} of ${l.aMissed} days). These two tend to pull apart — a ${l.strengthLabel} pattern in the last ${days.length} finished days, not proof that one causes the other.`;
    }
    return { windowDays: days.length, excludedWeekly, links: top };
  }

  /* ---------- CSV import with preview and duplicate handling ----------
     Accepts HabitForge's own CSV export and common spreadsheet shapes:
     comma/semicolon/tab, quoted fields (commas and newlines inside),
     BOM, header aliases, ISO dates. Nothing is applied by parsing:
     parseCsvImport only previews; applyCsvImport is the explicit step
     and the caller snapshots first (same undo path as JSON import). */
  function parseCsvRows(text, delimiter) {
    const rows = []; let row = [], cell = "", quoted = false, line = 1, rowLine = 1;
    const src = text.replace(/^\ufeff/, "");
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (quoted) {
        if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
        else { if (ch === "\n") line++; cell += ch; }
      } else if (ch === '"' && cell === "") quoted = true;
      else if (ch === delimiter) { row.push(cell); cell = ""; }
      else if (ch === "\r" || ch === "\n") {
        if (ch === "\r" && src[i + 1] === "\n") i++;
        row.push(cell); cell = "";
        if (row.some((c) => c.trim() !== "")) rows.push({ line: rowLine, cells: row });
        row = []; line++; rowLine = line;
      } else cell += ch;
    }
    if (quoted) throw new Error("The CSV file has an unclosed quoted field.");
    row.push(cell);
    if (row.some((c) => c.trim() !== "")) rows.push({ line: rowLine, cells: row });
    return rows;
  }
  const csvNameKey = (name) => String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
  function parseCsvImport(text, current, today = todayKey()) {
    if (typeof text !== "string" || !text.trim()) throw new Error("The selected file is empty.");
    if (new TextEncoder().encode(text).length > LIMITS.importBytes)
      throw new Error("The CSV file is too large (20 MB limit).");
    const firstLine = text.replace(/^\ufeff/, "").split(/\r?\n/, 1)[0] || "";
    const delimiter = [";", "\t", ","].sort((x, y) =>
      firstLine.split(y).length - firstLine.split(x).length)[0];
    const rows = parseCsvRows(text, delimiter);
    if (rows.length < 2) throw new Error("The CSV file needs a header row and at least one data row.");
    if (rows.length > 200001) throw new Error("The CSV file has too many rows (200,000 limit).");
    const header = rows[0].cells.map((c) => c.trim().toLowerCase().replace(/[\s_-]+/g, ""));
    const col = (...names) => header.findIndex((h) => names.includes(h));
    const idx = { habit: col("habit", "name", "habitname", "title"),
      category: col("category", "group"), date: col("date", "day"),
      status: col("status", "state", "result"), value: col("value", "amount", "count", "quantity"),
      unit: col("unit", "units"), note: col("note", "notes", "comment") };
    if (idx.habit < 0 || idx.date < 0)
      throw new Error("The CSV header must include habit and date columns (for example: habit,category,date,status,value,unit,note).");
    const cur = normalizeState(current || { habits: [] }, { keepFutureDailyNotes: true });
    const existingByName = new Map();
    for (const h of cur.habits) {
      const k = csvNameKey(h.name);
      existingByName.set(k, existingByName.has(k) ? null : h); // null = ambiguous
    }
    const STATUS_ALIASES = { done: "done", complete: "done", completed: "done", yes: "done",
      "true": "done", "1": "done", partial: "partial", rest: "rest", skip: "skip",
      skipped: "skip", note: "note" };
    const unguard = (v) => { // undo export's formula guard so names round-trip
      const t = String(v ?? "").trim();
      return /^'[=+@-]/.test(t) ? t.slice(1) : t;
    };
    const invalid = []; let invalidCount = 0;
    const bad = (line, reason) => { invalidCount++; if (invalid.length < 8) invalid.push({ line, reason }); };
    const byHabit = new Map(); // nameKey -> {name, category, unit, entries: Map date->entry, values:[]}
    const dailyNotes = new Map();
    let duplicatesInFile = 0, conflictsInFile = 0;
    for (const { line, cells } of rows.slice(1)) {
      const get = (i) => i >= 0 && i < cells.length ? cells[i] : "";
      const name = unguard(get(idx.habit)).slice(0, LIMITS.name);
      let date = normalizeDigits(get(idx.date)).trim().replace(/\//g, "-");
      if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(date)) {
        const [y, m, d] = date.split("-"); date = `${y}-${pad(+m)}-${pad(+d)}`;
      }
      const rawStatus = get(idx.status).trim().toLowerCase();
      const status = idx.status < 0 ? "done" : STATUS_ALIASES[rawStatus];
      // Slice by row type: a daily note may hold LIMITS.dailyNote (500)
      // characters, a check-in note only LIMITS.note (280). Slicing to
      // 280 first silently truncated exported daily notes on re-import.
      const rawNote = unguard(get(idx.note));
      const note = Array.from(rawNote).slice(0, status === "note" ? LIMITS.dailyNote : LIMITS.note).join("");
      if (!name) { bad(line, "missing habit name"); continue; }
      if (!isDateKey(date)) { bad(line, `date "${get(idx.date).trim().slice(0, 24)}" is not YYYY-MM-DD`); continue; }
      if (date > today) { bad(line, "future date"); continue; }
      if (!status) { bad(line, `unknown status "${rawStatus.slice(0, 24)}"`); continue; }
      if (status === "note") {
        const textNote = note;
        if (!textNote) { bad(line, "daily note row without note text"); continue; }
        const prev = dailyNotes.get(date);
        if (prev === textNote) duplicatesInFile++;
        else { if (prev !== undefined) conflictsInFile++; dailyNotes.set(date, textNote); }
        continue;
      }
      let valueText = normalizeDigits(get(idx.value)).trim();
      if (delimiter === ";") valueText = valueText.replace(",", ".");
      let value = valueText === "" ? (status === "done" ? 1 : 0) : Number(valueText);
      if (!Number.isFinite(value) || value < 0 || value > LIMITS.targetMax) {
        bad(line, `value "${valueText.slice(0, 24)}" is not a number in range`); continue;
      }
      const key = csvNameKey(name);
      if (existingByName.get(key) === null) {
        bad(line, `more than one current habit is named "${name}"; rename one first`); continue;
      }
      if (!byHabit.has(key)) byHabit.set(key, { name,
        category: unguard(get(idx.category)).slice(0, LIMITS.category) || "Other",
        unit: unguard(get(idx.unit)).slice(0, LIMITS.unit), entries: new Map(), minDoneValue: null, hasNonOneDone: false });
      const bucket = byHabit.get(key);
      if (!bucket.unit) bucket.unit = unguard(get(idx.unit)).slice(0, LIMITS.unit);
      const entry = { status, value, note };
      const prev = bucket.entries.get(date);
      if (prev) {
        if (prev.status === entry.status && prev.value === entry.value && prev.note === entry.note)
          duplicatesInFile++;
        else { conflictsInFile++; bucket.entries.set(date, entry); } // last row wins, counted
      } else bucket.entries.set(date, entry);
      if (status === "done" && value > 0) {
        // Streaming minimum: a 200k-row file must not build a huge
        // array or spread it into Math.min (RangeError).
        if (bucket.minDoneValue === null || value < bucket.minDoneValue) bucket.minDoneValue = value;
        if (value !== 1) bucket.hasNonOneDone = true;
      }
    }
    let checkins = 0, duplicatesExisting = 0, conflictsExisting = 0;
    let earliest = "", latest = "";
    const newHabits = [], existingHabits = [];
    for (const [key, bucket] of byHabit) {
      const existing = existingByName.get(key);
      (existing ? existingHabits : newHabits).push(bucket.name);
      for (const [date, entry] of bucket.entries) {
        checkins++;
        if (!earliest || date < earliest) earliest = date;
        if (!latest || date > latest) latest = date;
        const prev = existing && (cur.checkins[existing.id] || {})[date];
        if (prev) {
          if (prev.status === entry.status && prev.value === entry.value && (prev.note || "") === entry.note)
            duplicatesExisting++;
          else conflictsExisting++;
        }
      }
    }
    let noteDuplicates = 0, noteConflicts = 0;
    for (const [date, textNote] of dailyNotes) {
      if (cur.dailyNotes[date] === textNote) noteDuplicates++;
      else if (cur.dailyNotes[date] !== undefined) noteConflicts++;
      if (!earliest || date < earliest) earliest = date;
      if (!latest || date > latest) latest = date;
    }
    if (!checkins && !dailyNotes.size)
      throw new Error("No valid check-ins or daily notes were found in the CSV file." +
        (invalid.length ? ` First problem, line ${invalid[0].line}: ${invalid[0].reason}.` : ""));
    const room = Math.max(0, LIMITS.habits - cur.habits.length);
    // Preview must warn about per-habit / daily-note caps BEFORE apply,
    // not only report dropped records afterwards. Union of existing and
    // imported dates per habit; new habits past the habit limit are
    // already counted in habitsOverLimit, so skip their check-ins here.
    let checkinsOverCap = 0, newSeen = 0;
    for (const [key, bucket] of byHabit) {
      const existing = existingByName.get(key);
      if (!existing && ++newSeen > room) continue;
      const dates = new Set(bucket.entries.keys());
      if (existing) for (const d of Object.keys(cur.checkins[existing.id] || {})) dates.add(d);
      checkinsOverCap += Math.max(0, dates.size - LIMITS.checkinsPerHabit);
    }
    const noteDates = new Set(dailyNotes.keys());
    for (const d of Object.keys(cur.dailyNotes)) noteDates.add(d);
    const dailyNotesOverCap = Math.max(0, noteDates.size - LIMITS.dailyNotes);
    return { delimiter, byHabit, dailyNotes,
      preview: { rows: rows.length - 1, checkins, dailyNotes: dailyNotes.size,
        newHabits, existingHabits, earliest, latest, invalid, invalidCount,
        duplicatesInFile, conflictsInFile, duplicatesExisting, conflictsExisting,
        noteDuplicates, noteConflicts,
        habitsOverLimit: Math.max(0, newHabits.length - room),
        checkinsOverCap, dailyNotesOverCap } };
  }
  function applyCsvImport(current, parsed, options = {}) {
    const csvWins = options.conflict === "csv";
    const now = typeof options.now === "number" ? options.now : Date.now();
    const cur = normalizeState(current, { keepFutureDailyNotes: true });
    const habits = [...cur.habits];
    const byName = new Map(habits.map((h) => [csvNameKey(h.name), h]));
    const checkins = Object.create(null);
    for (const [id, days] of Object.entries(cur.checkins))
      checkins[id] = JSON.parse(JSON.stringify(days));
    let applied = 0, skippedDuplicates = 0, skippedConflicts = 0, skippedOverLimit = 0, created = 0;
    for (const [key, bucket] of parsed.byHabit) {
      let habit = byName.get(key);
      if (!habit) {
        if (habits.length >= LIMITS.habits) { skippedOverLimit += bucket.entries.size; continue; }
        const dates = [...bucket.entries.keys()].sort();
        const counted = bucket.unit || bucket.hasNonOneDone;
        const target = counted && bucket.minDoneValue !== null
          ? bucket.minDoneValue : 1;
        habit = normalizeHabit({ id: uid("h"), name: bucket.name,
          type: counted ? "count" : "binary", schedule: "daily",
          category: bucket.category, target, unit: bucket.unit || (counted ? "times" : ""),
          startDate: dates[0] || todayKey(), createdAt: now,
          sortOrder: habits.length }, new Set(habits.map((h) => h.id)));
        habits.push(habit); byName.set(key, habit); created++;
      } else if ([...bucket.entries.keys()].some((d) => d < habit.startDate)) {
        // Imported history before the start date would be invisible in
        // stats; move the start earlier so nothing imported is hidden.
        const earliest = [...bucket.entries.keys()].sort()[0];
        habits[habits.indexOf(habit)] = habit = { ...habit, startDate: earliest,
          anchorDate: habit.anchorDate || habit.startDate };
      }
      checkins[habit.id] = checkins[habit.id] || {};
      for (const [date, entry] of bucket.entries) {
        const prev = checkins[habit.id][date];
        if (prev && prev.status === entry.status && prev.value === entry.value &&
            (prev.note || "") === entry.note) { skippedDuplicates++; continue; }
        if (prev && !csvWins) { skippedConflicts++; continue; }
        checkins[habit.id][date] = { ...entry, updatedAt: now };
        applied++;
      }
    }
    const dailyNotes = { ...cur.dailyNotes };
    const dailyNoteUpdatedAt = { ...cur.dailyNoteUpdatedAt };
    let notesApplied = 0;
    for (const [date, textNote] of parsed.dailyNotes) {
      if (dailyNotes[date] === textNote) { skippedDuplicates++; continue; }
      if (dailyNotes[date] !== undefined && !csvWins) { skippedConflicts++; continue; }
      dailyNotes[date] = textNote; dailyNoteUpdatedAt[date] = now; notesApplied++;
    }
    const state = normalizeState({ habits, checkins, dailyNotes, dailyNoteUpdatedAt,
      goals: cur.goals, settings: cur.settings, pro: cur.pro },
      { keepFutureDailyNotes: true });
    const kept = Object.values(state.checkins).reduce((n, d) => n + Object.keys(d).length, 0);
    const before = Object.values(cur.checkins).reduce((n, d) => n + Object.keys(d).length, 0);
    return { state, applied, notesApplied, created, skippedDuplicates,
      skippedConflicts, skippedOverLimit,
      droppedByCaps: Math.max(0, before + applied - kept) };
  }

  /* ---------- Home-screen widget snapshot + queued check-ins ----------
     The Android widget (native provider in the patched shell) shows
     this snapshot and queues one-tap check-ins on the device; the app
     applies the queue on open/resume. Applying is idempotent and
     never overwrites a rest/skip day or a future/pre-start date. */
  function widgetSnapshot(state, today = todayKey()) {
    const clean = state && Array.isArray(state.habits) ? state : { habits: [], checkins: {}, settings: {} };
    const due = dueToday(clean, today);
    const summary = todaySummary(clean, today);
    const rows = due.map((h) => {
      const e = (clean.checkins[h.id] || {})[today];
      const done = isDone(h, e);
      const rest = !!(e && (e.status === "rest" || e.status === "skip"));
      const weeklyMet = h.schedule === "weekly" &&
        weekProgress(h, clean.checkins[h.id] || {}, today, clean.settings.weekStartsOn).met;
      return { habit: h, done, rest, weeklyMet };
    }).sort((x, y) => (x.done || x.rest || x.weeklyMet) - (y.done || y.rest || y.weeklyMet) ||
      x.habit.sortOrder - y.habit.sortOrder);
    return { date: today, due: summary.due, done: summary.done,
      counted: summary.counted,
      habits: rows.slice(0, 4).map(({ habit, done, rest, weeklyMet }) => ({
        id: habit.id, name: Array.from(habit.name).slice(0, 40).join(""),
        done: done || weeklyMet, rest, checkable: !done && !rest && !weeklyMet,
        streak: streakInfo(habit, clean.checkins[habit.id] || {}, today,
          clean.settings.weekStartsOn).current,
        streakUnit: habit.schedule === "weekly" ? "weeks" : "days" })) };
  }
  function applyWidgetCheckins(state, pending, today = todayKey()) {
    const clean = normalizeState(state, { keepFutureDailyNotes: true });
    const list = (Array.isArray(pending) ? pending : [])
      .filter((p) => p && typeof p.habitId === "string" && isDateKey(p.date))
      .sort((a, b) => (a.queuedAt || 0) - (b.queuedAt || 0)).slice(0, 200);
    const checkins = Object.create(null);
    for (const [id, days] of Object.entries(clean.checkins))
      checkins[id] = JSON.parse(JSON.stringify(days));
    let applied = 0, skipped = 0;
    const consumed = [];
    for (const p of list) {
      consumed.push(`${p.habitId}|${p.date}|${p.queuedAt || 0}`);
      const habit = clean.habits.find((h) => h.id === p.habitId && !h.archived);
      if (!habit || p.date > today || p.date < habit.startDate ||
          !isScheduled(habit, p.date)) { skipped++; continue; }
      const prev = (checkins[habit.id] || {})[p.date];
      if (isDone(habit, prev) || (prev && (prev.status === "rest" || prev.status === "skip"))) {
        skipped++; continue;
      }
      checkins[habit.id] = checkins[habit.id] || {};
      checkins[habit.id][p.date] = { status: "done",
        value: habit.type === "binary" || habit.type === "avoid" ? 1
          : Math.max(habit.target, prev ? prev.value : 0),
        note: prev ? prev.note : "",
        updatedAt: typeof p.queuedAt === "number" && p.queuedAt > 0 ? p.queuedAt : Date.now() };
      applied++;
    }
    return { state: normalizeState({ ...clean, checkins }, { keepFutureDailyNotes: true }),
      applied, skipped, consumed };
  }

  /* ---------- Cue chaining ----------
     A habit chained after another becomes "next" the moment its cue
     habit is done today, until it is done/rest itself. */
  function chainDue(state, today = todayKey()) {
    const clean = state && Array.isArray(state.habits) ? state : { habits: [], checkins: {} };
    const out = [];
    for (const h of clean.habits) {
      if (h.archived || !h.cueAfterHabitId || !isScheduled(h, today)) continue;
      const cue = clean.habits.find((x) => x.id === h.cueAfterHabitId && !x.archived);
      if (!cue) continue;
      if (!isDone(cue, (clean.checkins[cue.id] || {})[today])) continue;
      const e = (clean.checkins[h.id] || {})[today];
      if (isDone(h, e) || (e && (e.status === "rest" || e.status === "skip"))) continue;
      if (h.schedule === "weekly" &&
          weekProgress(h, clean.checkins[h.id] || {}, today, clean.settings.weekStartsOn).met) continue;
      out.push({ habit: h, after: cue });
    }
    return out;
  }

  /* ---------- Shareable progress card data (made on-device) ----------
     Aggregates only: no notes, no daily-note text, nothing leaves the
     device until the user shares the rendered image themselves. */
  function progressCardData(state, today = todayKey()) {
    const clean = state && Array.isArray(state.habits) ? state : { habits: [], checkins: {}, settings: {} };
    const active = clean.habits.filter((h) => !h.archived);
    const summary = todaySummary(clean, today);
    const perHabit = active.map((h) => ({ habit: h,
      st: stats(h, clean.checkins[h.id] || {}, today, clean.settings.weekStartsOn) }));
    const longest = perHabit.reduce((best, cur) =>
      !best || cur.st.streak.current > best.st.streak.current ? cur : best, null);
    const totalCompletions = perHabit.reduce((n, x) => n + x.st.totalDone, 0);
    const averageRate30 = perHabit.length
      ? Math.round(perHabit.reduce((n, x) => n + x.st.rate30, 0) / perHabit.length) : 0;
    return { date: today, habitCount: active.length,
      dueToday: summary.due, doneToday: summary.done, countedToday: summary.counted,
      totalCompletions, averageRate30,
      longestStreak: longest ? longest.st.streak.current : 0,
      longestStreakUnit: longest && longest.habit.schedule === "weekly" ? "weeks" : "days",
      longestHabit: longest ? longest.habit.name : "",
      lines: [
        `${summary.done} of ${summary.counted} due habits done today`,
        longest && longest.st.streak.current > 0
          ? `${longest.st.streak.current}-${longest.habit.schedule === "weekly" ? "week" : "day"} streak: ${longest.habit.name}`
          : "Building the first streak",
        `${totalCompletions} total completions`,
        `${averageRate30}% average completion over 30 days`
      ] };
  }

  /* Reminder decision (pure, testable): each configured time fires once
     per habit per day. Fired state is keyed "habitId@HH:MM"; a legacy
     entry keyed by habitId alone still covers the first time, so an
     upgrade never re-notifies a reminder already handled today. */
  function reminderOccurrencesDue(state, now = new Date(), fired = {}) {
    if (!fired || typeof fired !== "object" || Array.isArray(fired)) fired = {};
    const clean = state && Array.isArray(state.habits) ? state : { habits: [], checkins: {} };
    const today = todayKey(now);
    const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const out = [];
    for (const h of clean.habits) {
      const times = Array.isArray(h.reminderTimes) && h.reminderTimes.length
        ? h.reminderTimes : (h.reminderTime ? [h.reminderTime] : []);
      if (h.archived || !times.length) continue;
      if (!isScheduled(h, today)) continue;
      const e = (clean.checkins[h.id] || {})[today];
      if (isDone(h, e) || (e && (e.status === "rest" || e.status === "skip"))) continue;
      if (h.schedule === "weekly" && weekProgress(h, clean.checkins[h.id] || {}, today, clean.settings && clean.settings.weekStartsOn).met) continue;
      times.forEach((time, i) => {
        if (time > hhmm) return;
        const key = `${h.id}@${time}`;
        for (const f of [fired[key], i === 0 ? fired[h.id] : undefined]) {
          if (f === today) return;
          if (f && typeof f === "object" && f.date === today) {
            if (f.dismissed) return;
            if (f.until && f.until > now.getTime()) return; // snoozed
          }
        }
        out.push({ habit: h, time, key });
      });
    }
    return out.sort((a, b) => a.time < b.time ? -1 : a.time > b.time ? 1 : 0);
  }
  function remindersDue(state, now = new Date(), fired = {}) {
    const seen = new Set(), out = [];
    for (const occ of reminderOccurrencesDue(state, now, fired))
      if (!seen.has(occ.habit.id)) { seen.add(occ.habit.id); out.push(occ.habit); }
    return out;
  }

  return {
    VERSION, LIMITS, TYPES, SCHEDULES, STATUSES, MILESTONES, DEFAULT_CATEGORIES,
    isDateKey, todayKey, addDays, diffDays, weekday, weekStartKey, monthKeys, dateRange,
    uid, normalizeDigits, normalizeHabit, normalizeState, defaultState,
    isScheduled, isDone, progress, streakInfo, strength, stats, heatmap, weekProgress, TEMPLATES,
    goalProgress, dueToday, todaySummary, exportState, parseImport, exportCsv, parseCsvImport, applyCsvImport, habitLinks, widgetSnapshot, applyWidgetCheckins, chainDue, progressCardData, remindersDue, reminderOccurrencesDue, importSummary, mergeStates, mergeExternal, undoSnapshot, serializeState, deserializeState, compactCheckins,
    SUPPORT_CONFIG, FEATURES, freePro, normalizePro, validateLicenseKey, activateLicense,
    entitlements, hasFeature, advancedInsights
  };
});
