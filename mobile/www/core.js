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
    { id: "reminders", tier: "free", label: "Per-habit reminders" },
    { id: "backupExport", tier: "free", label: "JSON backup export/import and CSV export" },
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
    return {
      id, name, type, schedule, weekdays,
      category: str(raw.category, LIMITS.category, "Other"),
      target: type === "binary" || type === "avoid" ? 1 : num(raw.target, 0.01, LIMITS.targetMax, type === "duration" ? 20 : 1),
      unit: str(raw.unit, LIMITS.unit, type === "duration" ? "minutes" : type === "count" ? "times" : ""),
      weeklyTarget: int(raw.weeklyTarget, 1, 7, 3),
      intervalDays: int(raw.intervalDays, 2, 30, 2),
      graceDays: int(raw.graceDays, 0, LIMITS.graceMax, 1),
      cue: str(raw.cue, LIMITS.cue),
      reminderTime: cleanTime(raw.reminderTime),
      startDate,
      archived: bool(raw.archived),
      createdAt: int(raw.createdAt, 0, 4102444800000, Date.now()),
      sortOrder: int(raw.sortOrder, 0, 100000, 0)
    };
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
      case "interval": return diffDays(key, habit.startDate) % habit.intervalDays === 0;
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
  function streakInfo(habit, days, today = todayKey(), weekStartsOn = 1) {
    days = days || {};
    if (habit.schedule === "weekly") return weeklyStreak(habit, days, today, weekStartsOn);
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
  function weeklyStreak(habit, days, today, weekStartsOn = 1) {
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

  function stats(habit, days, today = todayKey(), weekStartsOn = 1) {
    days = days || {};
    const pct = (done, due) => !due ? 0 : done >= due ? 100 : Math.min(99, Math.round((done / due) * 100));
    const windowRate = (n) => {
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
    };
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
      rate7: windowRate(7), rate30: windowRate(30), rate90: windowRate(90),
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

  function goalProgress(goal, state, today = todayKey()) {
    const habit = state.habits.find((h) => h.id === goal.habitId);
    let value = 0;
    if (habit) {
      const st = stats(habit, state.checkins[habit.id] || {}, today, state.settings && state.settings.weekStartsOn);
      value = goal.metric === "streak" ? st.streak.current
        : goal.metric === "total" ? st.totalDone : st.rate30;
    } else {
      // "All habits" goals: best current streak, every completion, or the
      // average 30-day rate across active habits.
      const active = state.habits.filter((h) => !h.archived);
      const all = active.map((h) => stats(h, state.checkins[h.id] || {}, today, state.settings && state.settings.weekStartsOn));
      if (goal.metric === "total") value = all.reduce((sum, st) => sum + st.totalDone, 0);
      else if (goal.metric === "rate30") value = all.length ? Math.round(all.reduce((sum, st) => sum + st.rate30, 0) / all.length) : 0;
      else value = all.reduce((m, st) => Math.max(m, st.streak.current), 0);
    }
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

  /* Reminder decision (pure, testable): fire once per habit per day. */
  function remindersDue(state, now = new Date(), fired = {}) {
    if (!fired || typeof fired !== "object" || Array.isArray(fired)) fired = {};
    const today = todayKey(now);
    const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const out = [];
    for (const h of state.habits) {
      if (h.archived || !h.reminderTime || h.reminderTime > hhmm) continue;
      if (!isScheduled(h, today)) continue;
      const e = (state.checkins[h.id] || {})[today];
      if (isDone(h, e) || (e && (e.status === "rest" || e.status === "skip"))) continue;
      if (h.schedule === "weekly" && weekProgress(h, state.checkins[h.id] || {}, today, state.settings && state.settings.weekStartsOn).met) continue;
      const f = fired[h.id];
      if (f === today) continue;
      if (f && typeof f === "object" && f.date === today) {
        if (f.dismissed) continue;
        if (f.until && f.until > now.getTime()) continue; // snoozed
      }
      out.push(h);
    }
    return out;
  }

  return {
    VERSION, LIMITS, TYPES, SCHEDULES, STATUSES, MILESTONES, DEFAULT_CATEGORIES,
    isDateKey, todayKey, addDays, diffDays, weekday, weekStartKey, monthKeys, dateRange,
    uid, normalizeDigits, normalizeHabit, normalizeState, defaultState,
    isScheduled, isDone, progress, streakInfo, strength, stats, heatmap, weekProgress, TEMPLATES,
    goalProgress, dueToday, todaySummary, exportState, parseImport, exportCsv, remindersDue, importSummary, mergeStates, mergeExternal, undoSnapshot, serializeState, deserializeState, compactCheckins,
    SUPPORT_CONFIG, FEATURES, freePro, normalizePro, validateLicenseKey, activateLicense,
    entitlements, hasFeature, advancedInsights
  };
});
