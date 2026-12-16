/* HabitForge app. Copyright (c) A.R.J. All rights reserved. */
(function () {
  "use strict";
  const Core = window.HabitForgeCore;
  const STORE_KEY = "habitforge.v1";
  const $ = (s, r = document) => r.querySelector(s);
  const REPO_URL = "https://github.com/ARJ-CODEX/habitforge";
  const SAMPLE_IDS = ["h_read", "h_walk", "h_meditate"];

  /* ---------- State ---------- */
  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return Core.defaultState();
      return Core.normalizeState(JSON.parse(raw));
    } catch { return Core.defaultState(); }
  }
  let state = load();
  let saveTimer = null;
  function save(immediate = false) {
    const write = () => {
      saveTimer = null;
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
      catch { toast("Storage is full or unavailable. Export a backup from Settings."); }
    };
    if (immediate) { if (saveTimer) clearTimeout(saveTimer); write(); return; }
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(write, 250);
  }

  /* ---------- DOM helpers (no HTML injection of user data) ---------- */
  function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") el.className = v;
      else if (k === "style") el.style.cssText = v; // CSSOM: CSP style-src stays strict
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, "");
      else if (v !== false && v != null) el.setAttribute(k, String(v));
    }
    for (const c of children.flat(9)) {
      if (c == null || c === false) continue;
      el.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return el;
  }
  const btn = (label, cls, onclick, attrs = {}) => h("button", { type: "button", class: cls, onclick, ...attrs }, label);

  let toastTimer = null;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 3400);
  }

  /* ---------- Navigation with browser/Android back ---------- */
  const VIEWS = [
    ["today", "Today", "🔥"], ["habits", "Habits", "⛓"], ["calendar", "Calendar", "▦"],
    ["stats", "Stats", "↗"], ["goals", "Goals", "◎"], ["pro", "Pro", "★"],
    ["guide", "Guide", "?"], ["settings", "Settings", "⚙"]
  ];
  let view = "today";
  let detailHabitId = null;
  let calCursor = Core.todayKey().slice(0, 7); // YYYY-MM
  let categoryFilter = "All";
  let modalStack = [];
  let suppressPop = 0;
  function goBack() { suppressPop++; try { history.back(); } catch { suppressPop--; } }

  function navigate(next, push = true) {
    view = next;
    detailHabitId = null;
    if (push) { try { history.pushState({ view: next }, ""); } catch { /* file:// */ } }
    render();
    window.scrollTo({ top: 0 });
  }
  function openDetail(id) { detailHabitId = id; render(); window.scrollTo({ top: 0 }); }
  window.addEventListener("popstate", (e) => {
    if (suppressPop > 0) { suppressPop--; return; }
    if (modalStack.length) { closeModal(true); return; }
    view = (e.state && e.state.view) || "today";
    detailHabitId = null;
    render();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modalStack.length) closeModal();
  });

  function renderNav() {
    const nav = $("#navList");
    nav.replaceChildren(...VIEWS.map(([id, label, icon]) => {
      const b = h("button", {
        type: "button", class: "nav-item" + (view === id ? " active" : ""),
        "aria-current": view === id ? "page" : "false",
        onclick: () => { detailHabitId = null; navigate(id); }
      }, h("span", { class: "nav-dot", "aria-hidden": "true" }, icon), h("span", {}, label));
      b.setAttribute("role", "listitem");
      return b;
    }));
  }

  const TITLES = {
    today: ["Today", "Tap the circle when a habit is done."],
    habits: ["Habits", "Tap a habit name to see its progress."],
    calendar: ["Calendar", "Tap any day to review or correct it."],
    stats: ["Statistics", "Tap a habit name to see its progress."],
    goals: ["Goals", "Targets that update from your check-ins."],
    pro: ["Pro and support", "Free is complete. Pro adds extras and supports development."],
    guide: ["Guide", "Start here if anything is unclear."],
    settings: ["Settings", "Reminders, backup, and your data."]
  };

  function render() {
    renderNav();
    const detail = detailHabitId ? state.habits.find((x) => x.id === detailHabitId) : null;
    if (detailHabitId && !detail) detailHabitId = null;
    const [title, sub] = detail ? [detail.name, "Habit detail"] : TITLES[view];
    $("#viewTitle").textContent = title;
    $("#viewSub").textContent = sub;
    $("#backBtn").hidden = !detail;
    $("#addBtn").hidden = !!detail || (view !== "today" && view !== "habits");
    const root = $("#view");
    root.className = "view-enter";
    root.replaceChildren();
    if (detail) renderDetail(root, detail);
    else ({ today: renderToday, habits: renderHabits, calendar: renderCalendar, stats: renderStats, goals: renderGoals, pro: renderPro, guide: renderGuide, settings: renderSettings })[view](root);
  }
  $("#backBtn").addEventListener("click", () => { detailHabitId = null; render(); });
  $("#addBtn").addEventListener("click", () => openHabitEditor(null));

  /* ---------- Check-in actions ---------- */
  function setCheckin(habit, key, entry) {
    if (!state.checkins[habit.id]) state.checkins[habit.id] = {};
    if (entry === null) delete state.checkins[habit.id][key];
    else state.checkins[habit.id][key] = { ...entry, updatedAt: Date.now() };
    if (!Object.keys(state.checkins[habit.id]).length) delete state.checkins[habit.id];
    save();
  }
  function toggleDone(habit, key = Core.todayKey()) {
    const days = state.checkins[habit.id] || {};
    const entry = days[key];
    if (Core.isDone(habit, entry)) { setCheckin(habit, key, null); toast("Check-in removed."); }
    else {
      setCheckin(habit, key, { status: "done", value: habit.type === "binary" || habit.type === "avoid" ? 1 : Math.max(habit.target, entry ? entry.value : 0), note: entry ? entry.note : "" });
      const st = Core.stats(habit, state.checkins[habit.id] || {});
      toast(Core.MILESTONES.includes(st.streak.current)
        ? `Milestone reached: ${st.streak.current}-day streak for ${habit.name}.`
        : `${habit.name} done. Streak: ${st.streak.current}.`);
      if (state.settings.sound) beep();
    }
    render();
  }
  function markRest(habit, key = Core.todayKey()) {
    const entry = (state.checkins[habit.id] || {})[key];
    if (entry && (entry.status === "rest" || entry.status === "skip")) setCheckin(habit, key, null);
    else setCheckin(habit, key, { status: "rest", value: 0, note: entry ? entry.note : "" });
    render();
  }
  let audioCtx = null;
  function beep() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 880; g.gain.setValueAtTime(0.08, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.25);
      o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + 0.3);
    } catch { /* sound is optional */ }
  }

  function scheduleLabel(habit) {
    const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    if (habit.schedule === "daily") return "Every day";
    if (habit.schedule === "weekdays") return habit.weekdays.map((d) => names[d]).join(" · ");
    if (habit.schedule === "weekly") return `${habit.weeklyTarget}× per week`;
    return `Every ${habit.intervalDays} days`;
  }
  function targetLabel(habit) {
    if (habit.type === "binary") return "Yes / no";
    if (habit.type === "avoid") return "Avoid";
    return `${habit.target} ${habit.unit}`;
  }

  function emptyState(title, text, actions = []) {
    return h("div", { class: "empty" }, h("h2", {}, title), h("p", {}, text),
      actions.length ? h("div", { class: "empty-actions" }, actions) : null);
  }
  const hasSamples = () => state.habits.some((x) => SAMPLE_IDS.includes(x.id));
  function dismissWelcome() { state.settings.onboarded = true; save(true); render(); }
  function removeSamples() {
    state.habits = state.habits.filter((x) => !SAMPLE_IDS.includes(x.id));
    for (const id of SAMPLE_IDS) delete state.checkins[id];
    state.goals = state.goals.filter((g) => !SAMPLE_IDS.includes(g.habitId));
    state.settings.onboarded = true;
    save(true); render(); toast("Sample habits removed. Create your first habit.");
  }
  function welcomeCard() {
    return h("section", { class: "card welcome", "aria-label": "Welcome to HabitForge" },
      h("h2", {}, "Welcome to HabitForge"),
      h("p", {}, "The three habits below are samples with example history, so you can see how streaks and statistics look. Keep them, remove them, or create your own — nothing here is sent anywhere; your data stays on this device."),
      h("ol", { class: "steps" },
        h("li", {}, "Tap the gold circle on a habit when you have done it today."),
        h("li", {}, "Tap a habit name to see its streak, calendar heatmap, and statistics."),
        h("li", {}, "Use New habit to add your own. Only a name is required.")),
      h("div", { class: "empty-actions" },
        btn("Create my first habit", "primary-btn", () => openHabitEditor(null)),
        btn("Keep the sample habits", "gold-btn", dismissWelcome),
        btn("Remove samples, start empty", "ghost-btn", () =>
          confirmAction("Remove the three sample habits and their example history?", removeSamples, true, { confirm: "Remove samples", cancel: "Keep them" }))));
  }

  function habitCard(habit, key = Core.todayKey(), showActions = true, opts = {}) {
    const days = state.checkins[habit.id] || {};
    const entry = days[key];
    const done = Core.isDone(habit, entry);
    const rest = entry && (entry.status === "rest" || entry.status === "skip");
    const st = Core.stats(habit, days);
    const check = btn(rest ? "◐" : "✓", "check-btn" + (rest ? " rest" : ""), () => toggleDone(habit, key),
      { "aria-pressed": done ? "true" : "false", "aria-label": `${done ? "Undo" : "Complete"} ${habit.name} for ${key}` });
    const badges = h("div", { class: "badges" },
      st.streak.current > 0 ? h("span", { class: "badge streak" }, `🔥 ${st.streak.current}${habit.schedule === "weekly" ? "-week" : "-day"} streak`) : null,
      rest ? h("span", { class: "badge" }, "Rest day") : null,
      habit.archived ? h("span", { class: "badge" }, "Archived") : null);
    const title = opts.plainTitle
      ? h("h3", {}, habit.name)
      : h("h3", {}, btn(habit.name, "habit-name", () => openDetail(habit.id),
          { "aria-label": `See progress for ${habit.name}` }));
    const body = h("div", { style: "flex:1;min-width:0" }, title,
      h("p", { class: "meta" }, `${scheduleLabel(habit)} · ${targetLabel(habit)} · ${habit.category}${habit.cue ? " · Cue: " + habit.cue : ""}${habit.reminderTime ? " · Reminder " + habit.reminderTime : ""}`),
      badges.children.length ? badges : null);
    const card = h("article", { class: "card" + (done ? " done" : "") },
      h("div", { class: "card-head" }, check, body));
    if (habit.type === "count" || habit.type === "duration") {
      const input = h("input", { type: "number", min: "0", step: "any", inputmode: "decimal",
        value: entry && entry.value ? String(entry.value) : "", "aria-label": `${habit.name} value in ${habit.unit}`, placeholder: `0 ${habit.unit}` });
      const log = () => {
        const v = Number(input.value);
        if (!Number.isFinite(v) || v < 0) { toast("Enter a valid number."); return; }
        if (v === 0) setCheckin(habit, key, null);
        else setCheckin(habit, key, { status: v >= habit.target ? "done" : "partial", value: v, note: entry ? entry.note : "" });
        render();
      };
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") log(); });
      card.append(
        h("div", { class: "progress", role: "progressbar", "aria-valuenow": String(Math.round(Core.progress(habit, entry) * 100)), "aria-valuemin": "0", "aria-valuemax": "100", "aria-label": `${habit.name} progress` },
          h("i", { style: `width:${Math.round(Core.progress(habit, entry) * 100)}%` })),
        h("div", { class: "value-row" }, input, h("span", { class: "meta" }, `/ ${habit.target} ${habit.unit}`),
          btn("Save", "small-btn", log, { "aria-label": `Save ${habit.name} value` }),
          btn(`+${habit.type === "duration" ? 5 : 1} ${habit.unit}`, "small-btn", () => {
            const v = (entry ? entry.value : 0) + (habit.type === "duration" ? 5 : 1);
            setCheckin(habit, key, { status: v >= habit.target ? "done" : "partial", value: v, note: entry ? entry.note : "" });
            render();
          })));
    }
    if (showActions) {
      card.append(h("div", { class: "card-actions" },
        btn(rest ? "Undo rest day" : "Rest day", "small-btn", () => markRest(habit, key),
          { "aria-label": `${rest ? "Undo rest day for" : "Mark a rest day for"} ${habit.name}` }),
        btn(entry && entry.note ? "Edit note" : "Add note", "small-btn", () => openNoteEditor(habit, key)),
        btn("Edit habit", "small-btn", () => openHabitEditor(habit))));
    }
    return card;
  }

  /* ---------- Views ---------- */
  function renderToday(root) {
    // Existing users upgrading with their own habits are not new users.
    if (!state.settings.onboarded && state.habits.length && !hasSamples()) {
      state.settings.onboarded = true; save();
    }
    if (!state.settings.onboarded) root.append(welcomeCard());
    const today = Core.todayKey();
    const summary = Core.todaySummary(state, today);
    const due = Core.dueToday(state, today);
    const circumference = 2 * Math.PI * 56;
    const ring = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    ring.setAttribute("viewBox", "0 0 132 132");
    ring.innerHTML = `<circle class="ring-bg" cx="66" cy="66" r="56"/><circle class="ring-fg" cx="66" cy="66" r="56" stroke-dasharray="${circumference}" stroke-dashoffset="${circumference * (1 - summary.ratio)}"/>`;
    const bestStreak = state.habits.filter((x) => !x.archived)
      .reduce((m, x) => Math.max(m, Core.stats(x, state.checkins[x.id] || {}).streak.current), 0);
    const weekDone = state.habits.filter((x) => !x.archived).reduce((sum, x) =>
      sum + Core.dateRange(today, 7).filter((k) => Core.isDone(x, (state.checkins[x.id] || {})[k])).length, 0);
    root.append(h("section", { class: "hero", "aria-label": "Today summary" },
      h("div", { class: "flame-ring" }, ring,
        h("div", { class: "flame-center" }, h("span", { class: "flame", "aria-hidden": "true" }, "🔥"),
          h("strong", {}, `${summary.done}/${Math.max(0, summary.due - summary.rest)}`), h("small", {}, "done today"))),
      h("div", { class: "hero-stats" },
        h("div", { class: "stat" }, h("strong", {}, String(bestStreak)), h("span", {}, "Longest current streak (days)")),
        h("div", { class: "stat" }, h("strong", {}, String(weekDone)), h("span", {}, "Completions in the last 7 days")),
        h("p", { class: "hero-msg" }, !due.length ? "Nothing is due today."
          : summary.done >= Math.max(0, summary.due - summary.rest) && summary.due > summary.rest
            ? "All due habits are done for today."
            : `${summary.due - summary.rest - summary.done} due habit${summary.due - summary.rest - summary.done === 1 ? "" : "s"} still to do today.`))));
    if (!state.habits.some((x) => !x.archived)) {
      root.append(emptyState("No habits yet",
        "Create your first habit — only a name is required. You can also restore the sample habits, or import a backup from Settings.",
        [btn("Create your first habit", "primary-btn", () => openHabitEditor(null)),
         btn("Restore sample habits", "ghost-btn", () => { const pro = state.pro; state = Core.defaultState(); state.pro = pro; state.settings.onboarded = true; save(true); render(); }),
         btn("Import a backup", "ghost-btn", () => navigate("settings"))]));
      return;
    }
    if (!due.length) root.append(emptyState("Nothing due today",
      "No habit is scheduled for today. Your other habits are listed below.",
      [btn("View all habits", "gold-btn", () => navigate("habits"))]));
    else root.append(h("div", { class: "grid" }, due.map((x) => habitCard(x, today))));
    const upcoming = state.habits.filter((x) => !x.archived && !due.includes(x));
    if (upcoming.length) {
      root.append(h("h2", { class: "section" }, "Not due today"),
        h("div", { class: "grid" }, upcoming.map((x) => habitCard(x, today))));
    }
  }

  function renderHabits(root) {
    if (!state.habits.length) {
      root.append(emptyState("No habits yet", "Create your first habit — only a name is required.",
        [btn("Create your first habit", "primary-btn", () => openHabitEditor(null))]));
      return;
    }
    const cats = ["All", ...new Set(state.habits.map((x) => x.category))];
    root.append(h("div", { class: "toolbar", role: "group", "aria-label": "Filter by category" },
      cats.map((c) => btn(c, "chip", () => { categoryFilter = c; render(); }, { "aria-pressed": categoryFilter === c ? "true" : "false" })),
      h("span", { class: "spacer" }),
      btn(state.settings.showArchived ? "Hide archived" : "Show archived", "ghost-btn", () => {
        state.settings.showArchived = !state.settings.showArchived; save(); render();
      })));
    const list = state.habits.filter((x) =>
      (categoryFilter === "All" || x.category === categoryFilter) &&
      (state.settings.showArchived || !x.archived));
    if (!list.length) {
      const archivedHidden = state.habits.some((x) => x.archived) && !state.settings.showArchived;
      root.append(emptyState("No habits in this view",
        archivedHidden ? "Archived habits are hidden. Show them, or clear the category filter."
          : "No habit matches this category filter.",
        [btn("Show all categories", "gold-btn", () => { categoryFilter = "All"; render(); }),
         archivedHidden ? btn("Show archived habits", "ghost-btn", () => { state.settings.showArchived = true; save(); render(); }) : null].filter(Boolean)));
      return;
    }
    root.append(h("div", { class: "grid" }, list.map((habit) => {
      const card = habitCard(habit);
      card.append(h("div", { class: "card-actions" },
        btn(habit.archived ? "Restore" : "Archive", "small-btn", () => { habit.archived = !habit.archived; save(); render(); toast(habit.archived ? "Habit archived. History kept." : "Habit restored."); }),
        btn("Delete", "small-btn", () => confirmAction(`Delete “${habit.name}” and its history? This cannot be undone.`, () => {
          state.habits = state.habits.filter((x) => x.id !== habit.id);
          delete state.checkins[habit.id];
          save(true); render(); toast("Habit deleted.");
        }, false, { confirm: "Delete habit", cancel: "Keep habit" }))));
      if (habit.archived) card.style.opacity = "0.65";
      return card;
    })));
  }

  function renderCalendar(root) {
    if (!state.habits.some((x) => !x.archived)) {
      root.append(emptyState("No habits to show", "Create a habit and its scheduled days will appear here. Tap a day later to review or correct check-ins.",
        [btn("Create your first habit", "primary-btn", () => openHabitEditor(null))]));
      return;
    }
    const [y, m] = calCursor.split("-").map(Number);
    const first = `${y}-${String(m).padStart(2, "0")}-01`;
    const start = Core.weekStartKey(first, state.settings.weekStartsOn);
    const monthName = new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const shift = (delta) => {
      const d = new Date(y, m - 1 + delta, 1);
      calCursor = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      render();
    };
    root.append(h("div", { class: "calendar-head" },
      btn("← Prev", "ghost-btn", () => shift(-1), { "aria-label": "Previous month" }),
      h("h2", {}, monthName),
      btn("Today", "ghost-btn", () => { calCursor = Core.todayKey().slice(0, 7); render(); }),
      btn("Next →", "ghost-btn", () => shift(1), { "aria-label": "Next month" })));
    const dow = state.settings.weekStartsOn === 1 ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const grid = h("div", { class: "cal-grid", role: "grid", "aria-label": monthName },
      dow.map((d) => h("div", { class: "cal-dow" }, d)));
    const today = Core.todayKey();
    for (let i = 0; i < 42; i++) {
      const key = Core.addDays(start, i);
      const inMonth = key.slice(0, 7) === calCursor;
      const dots = state.habits.filter((x) => !x.archived && Core.isScheduled(x, key)).map((x) => {
        const e = (state.checkins[x.id] || {})[key];
        const cls = Core.isDone(x, e) ? "done" : e && (e.status === "rest" || e.status === "skip") ? "rest" : key < today ? "miss" : "";
        return h("span", { class: "dot " + cls, title: x.name });
      });
      grid.append(btn("", "cal-day" + (inMonth ? "" : " other") + (key === today ? " today" : ""),
        () => openDayEditor(key), { "aria-label": `Open ${key}` })
        .appendChild(h("span", { class: "dnum" }, String(Number(key.slice(8))))).parentNode);
      grid.lastChild.append(h("span", { class: "cal-dots" }, dots));
    }
    root.append(grid, h("div", { class: "legend" },
      h("span", {}, h("i", { style: "background:var(--gold)" }), "Done"),
      h("span", {}, h("i", { style: "background:var(--muted)" }), "Rest"),
      h("span", {}, h("i", { style: "background:var(--red)" }), "Missed"),
      h("span", {}, "Tap a day to review or correct check-ins.")));
  }

  function heatmapEl(habit, weeks = 26) {
    const cols = Core.heatmap(habit, state.checkins[habit.id] || {}, Core.todayKey(), weeks, state.settings.weekStartsOn);
    return h("div", { class: "heatmap", role: "img", "aria-label": `${habit.name} activity for the last ${weeks} weeks` },
      cols.map((col) => h("div", { class: "heat-col" },
        col.map((c) => h("span", { class: `heat l${c.level}`, title: c.key })))));
  }

  function renderDetail(root, habit) {
    const days = state.checkins[habit.id] || {};
    const st = Core.stats(habit, days);
    root.append(habitCard(habit, Core.todayKey(), true, { plainTitle: true }));
    const heatmapWeeks = Core.hasFeature(state, "extendedHeatmap") ? 52 : 26;
    root.append(h("section", { class: "card", style: "margin-top:14px" },
      h("h2", { class: "section", style: "margin-top:0" }, `Last ${heatmapWeeks} weeks`), heatmapEl(habit, heatmapWeeks),
      heatmapWeeks === 26
        ? h("p", { class: "meta" }, "Pro extends this heatmap to 52 weeks. ",
            btn("See Pro", "small-btn", () => navigate("pro")))
        : null,
      h("div", { class: "legend" },
        h("span", {}, h("i", { class: "heat l4", style: "display:inline-block" }), "Done"),
        h("span", {}, h("i", { class: "heat l3", style: "display:inline-block" }), "Partial"),
        h("span", {}, h("i", { class: "heat l5", style: "display:inline-block" }), "Rest"),
        h("span", {}, h("i", { class: "heat l1", style: "display:inline-block" }), "Scheduled"))));
    const rows = [
      ["Current streak", `${st.streak.current}${habit.schedule === "weekly" ? " weeks" : " days"}`],
      ["Best streak", `${st.streak.best}${habit.schedule === "weekly" ? " weeks" : " days"}`],
      ["Habit strength", `${st.strength} / 100`],
      ["Completion 7 / 30 / 90 days", `${st.rate7}% / ${st.rate30}% / ${st.rate90}%`],
      ["Total completions", String(st.totalDone)],
      ["Rest days", String(st.restDays)],
      ["Grace days used in current streak", String(st.streak.graceUsed)],
      ["Next milestone", st.nextMilestone ? `${st.nextMilestone} (at ${st.streak.current})` : "All milestones reached"]
    ];
    root.append(h("section", { class: "card", style: "margin-top:14px" },
      h("h2", { class: "section", style: "margin-top:0" }, "Statistics"),
      h("table", {}, h("tbody", {}, rows.map(([a, b]) => h("tr", {}, h("th", { scope: "row" }, a), h("td", {}, b))))),
      h("div", { class: "progress", "aria-hidden": "true" }, h("i", { style: `width:${Math.round(st.milestoneProgress * 100)}%` }))));
    root.append(weekdayChart(habit, st));
  }

  function weekdayChart(habit, st) {
    const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const order = state.settings.weekStartsOn === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
    return h("section", { class: "card", style: "margin-top:14px" },
      h("h2", { class: "section", style: "margin-top:0" }, `${habit.name} by weekday`),
      h("div", { class: "bars", role: "img", "aria-label": order.map((d) => {
        const w = st.byWeekday[d]; return `${names[d]} ${w.due ? Math.round(w.done / w.due * 100) : 0}%`;
      }).join(", ") },
        order.map((d) => {
          const w = st.byWeekday[d];
          const pct = w.due ? Math.round(w.done / w.due * 100) : 0;
          return h("div", { class: "bar-col" },
            h("span", {}, pct + "%"),
            h("div", { class: "bar", style: `height:${Math.max(3, pct)}%` }),
            h("span", {}, names[d]));
        })));
  }

  function renderStats(root) {
    const active = state.habits.filter((x) => !x.archived);
    if (!active.length) {
      root.append(emptyState("No statistics yet", "Create a habit and check in on Today. Streaks, strength, and completion rates will appear here.",
        [btn("Create your first habit", "primary-btn", () => openHabitEditor(null))]));
      return;
    }
    const table = h("table", {},
      h("thead", {}, h("tr", {}, ["Habit", "Streak", "Best streak", "Strength / 100", "Last 7 days", "Last 30 days", "Last 90 days", "Total done"].map((x) => h("th", { scope: "col" }, x)))),
      h("tbody", {}, active.map((habit) => {
        const st = Core.stats(habit, state.checkins[habit.id] || {});
        return h("tr", {},
          h("td", {}, btn(habit.name, "small-btn", () => openDetail(habit.id), { "aria-label": `See progress for ${habit.name}` })),
          h("td", {}, `🔥 ${st.streak.current}`), h("td", {}, String(st.streak.best)),
          h("td", {}, String(st.strength)), h("td", {}, st.rate7 + "%"),
          h("td", {}, st.rate30 + "%"), h("td", {}, st.rate90 + "%"), h("td", {}, String(st.totalDone)));
      })));
    root.append(h("section", { class: "card", style: "overflow-x:auto" }, table));
    root.append(advancedInsightsCard());
    root.append(h("p", { class: "meta", style: "margin-top:14px" }, "Heatmaps show the last 26 weeks. Tap a habit name above for its weekday pattern and full statistics."));
    for (const habit of active.slice(0, 6)) {
      root.append(h("section", { class: "card", style: "margin-top:14px" },
        h("h2", { class: "section", style: "margin-top:0" }, habit.name), heatmapEl(habit)));
    }
  }

  function renderGoals(root) {
    if (!state.goals.length) {
      root.append(emptyState("No goals yet",
        state.habits.some((x) => !x.archived)
          ? "A goal tracks a streak, a total number of completions, or a 30-day completion rate. It updates automatically from your check-ins — for example, “Reach a 30-day streak”."
          : "Create a habit first, then set a goal for it, such as a 30-day streak.",
        state.habits.some((x) => !x.archived)
          ? [btn("Create your first goal", "primary-btn", () => openGoalEditor(null))]
          : [btn("Create your first habit", "primary-btn", () => openHabitEditor(null))]));
      return;
    }
    root.append(h("div", { class: "toolbar" },
      h("span", { class: "meta" }, "Goals update automatically from your check-ins."),
      h("span", { class: "spacer" }),
      btn("+ New goal", "gold-btn", () => openGoalEditor(null))));
    root.append(h("div", { class: "grid" }, state.goals.map((goal) => {
      const p = Core.goalProgress(goal, state);
      const habit = state.habits.find((x) => x.id === goal.habitId);
      const metricLabel = { streak: habit ? "day streak" : "day best streak", total: "completions", rate30: "% over 30 days" }[goal.metric];
      return h("article", { class: "card" + (p.complete ? " done" : "") },
        h("h3", {}, (p.complete ? "🏆 " : "◎ ") + goal.title),
        h("p", { class: "meta" }, `${habit ? habit.name + " · " : "All habits · "}${p.value} / ${goal.target} ${metricLabel}${goal.deadline ? " · by " + goal.deadline : ""}`),
        h("div", { class: "progress", role: "progressbar", "aria-valuenow": String(Math.round(p.ratio * 100)), "aria-valuemin": "0", "aria-valuemax": "100" },
          h("i", { style: `width:${Math.round(p.ratio * 100)}%` })),
        h("div", { class: "card-actions" },
          btn("Edit", "small-btn", () => openGoalEditor(goal)),
          btn("Delete", "small-btn", () => confirmAction(`Delete goal “${goal.title}”?`, () => {
            state.goals = state.goals.filter((g) => g.id !== goal.id); save(true); render();
          }, false, { confirm: "Delete goal", cancel: "Keep goal" }))));
    })));
  }

  /* ---------- Pro and support ----------
     Free is the complete app; Pro adds extras only. No payment is taken
     in the app: checkout, sponsor, and crypto details come from
     Core.SUPPORT_CONFIG, which ships empty until A.R.J supplies real
     public details, so those paths render as clearly unavailable
     placeholders instead of fake buttons or invented addresses. */
  function advancedInsightsCard() {
    const card = h("section", { class: "card pro-card", style: "margin-top:14px", "aria-label": "Advanced insights" },
      h("h2", { class: "section", style: "margin-top:0" }, "Advanced insights ",
        h("span", { class: "badge streak" }, "Pro")));
    if (!Core.hasFeature(state, "advancedInsights")) {
      card.append(
        h("p", { class: "meta" }, "Pro adds cross-habit insights: your best weekday overall, average habit strength, and your most consistent habit. Everything above stays free."),
        h("div", { class: "card-actions" }, btn("See Pro and support", "gold-btn", () => navigate("pro"))));
      return card;
    }
    const ins = Core.advancedInsights(state);
    if (!ins) {
      card.append(h("p", { class: "meta" }, "Create a habit and check in; insights will appear here."));
      return card;
    }
    const weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const rows = [
      ["Active habits", String(ins.habitCount)],
      ["Total completions", String(ins.totalCompletions)],
      ["Longest current streak", `${ins.longestCurrentStreak} days`],
      ["Average habit strength", `${ins.averageStrength} / 100`],
      ["Average completion, last 30 days", `${ins.averageRate30}%`],
      ["Best weekday overall", ins.bestWeekday >= 0 ? `${weekdayNames[ins.bestWeekday]} (${ins.bestWeekdayRate}%)` : "Not enough data yet"],
      ["Most consistent habit (90 days)", ins.mostConsistentHabit ? `${ins.mostConsistentHabit} (${ins.mostConsistentRate90}%)` : "Not enough data yet"]
    ];
    card.append(h("table", {}, h("tbody", {}, rows.map(([a, b]) =>
      h("tr", {}, h("th", { scope: "row" }, a), h("td", {}, b))))));
    return card;
  }

  function renderPro(root) {
    const ent = Core.entitlements(state);
    const isPro = ent.plan === "pro";
    const cfg = Core.SUPPORT_CONFIG;

    const status = h("section", { class: "card pro-card", "aria-label": "Your plan" },
      h("h2", { class: "section", style: "margin-top:0" }, isPro ? "HabitForge Pro is active" : "You are on the free plan"),
      h("p", {}, isPro
        ? `Pro is active on this device${ent.pro.activatedAt ? " since " + new Date(ent.pro.activatedAt).toLocaleDateString() : ""} (license key ending ${ent.pro.keyLast4}). Thank you for supporting HabitForge.`
        : "The free plan is the complete habit tracker — habits, streaks, calendar, statistics, goals, reminders, and backup/export are all included, with no account and no ads. Pro only adds extras; nothing you use today is taken away."),
      h("p", { class: "meta" }, cfg.checkoutUrl
        ? "Pro is sold through the checkout page linked below. This app itself never takes or processes payment."
        : "Pro cannot be bought yet: no checkout, sponsor page, or crypto payment details are configured, so there is nothing to pay and no payment is taken here. If A.R.J has already issued you a license key, you can activate it below."));
    root.append(status);

    const featureList = (tier) => h("ul", { class: "feature-list" },
      Core.FEATURES.filter((f) => f.tier === tier).map((f) => h("li", {}, f.label)));
    root.append(h("div", { class: "grid", style: "margin-top:14px" },
      h("section", { class: "card", "aria-label": "Free plan includes" },
        h("h2", { class: "section", style: "margin-top:0" }, "Free — included for everyone"), featureList("free")),
      h("section", { class: "card pro-card", "aria-label": "Pro adds" },
        h("h2", { class: "section", style: "margin-top:0" }, "Pro — adds on top"), featureList("pro"),
        h("p", { class: "meta" }, "Pro also supports continued HabitForge development by A.R.J. Further Pro extras may be added in future releases; they are not promised features of a key bought today."))));

    // License activation: honest local-only validation.
    const keyInput = h("input", {
      type: "text", autocomplete: "off", autocapitalize: "characters", spellcheck: "false",
      placeholder: "HF-PRO-XXXX-XXXX-XXXX-XXXX", "aria-label": "HabitForge Pro license key",
      style: "flex:1 1 260px;min-width:0;text-transform:uppercase"
    });
    const keyStatus = h("p", { class: "meta", role: "status", "aria-live": "polite" });
    const activate = () => {
      const result = Core.activateLicense(keyInput.value);
      if (!result.ok) {
        keyStatus.textContent = result.message;
        keyStatus.className = "meta pro-error";
        keyInput.focus();
        return;
      }
      state.pro = result.pro;
      save(true);
      render();
      toast(result.message);
    };
    keyInput.addEventListener("keydown", (e) => { if (e.key === "Enter") activate(); });
    const license = h("section", { class: "card", style: "margin-top:14px", "aria-label": "Activate a license key" },
      h("h2", { class: "section", style: "margin-top:0" }, isPro ? "License key" : "Already have a license key?"),
      h("p", { class: "meta" }, "Keys look like HF-PRO-XXXX-XXXX-XXXX-XXXX. Activation checks the key's format and checksum on this device only — no server, account, or network is involved, so it also works offline. That also means it is not copy protection, and HabitForge does not pretend otherwise. Your full key is never stored or included in backups; only its last group and a fingerprint are kept on this device."),
      isPro
        ? h("div", { class: "card-actions" },
            btn("Remove Pro license from this device", "danger-btn", () =>
              confirmAction("Remove the Pro license from this device? Your habits and history stay exactly as they are; you can re-enter the key later.", () => {
                state.pro = Core.freePro(); save(true); render(); toast("Pro license removed. You are on the free plan; no data was changed.");
              }, true, { confirm: "Remove license", cancel: "Keep Pro" })))
        : h("div", {},
            h("div", { class: "value-row" }, keyInput, btn("Activate Pro", "gold-btn", activate)),
            keyStatus));
    root.append(license);

    // Support paths: real links only when configured, honest placeholders until then.
    const support = h("section", { class: "card", style: "margin-top:14px", "aria-label": "Support HabitForge" },
      h("h2", { class: "section", style: "margin-top:0" }, "Support HabitForge"));
    const actions = h("div", { class: "card-actions" });
    if (cfg.checkoutUrl) actions.append(h("a", { class: "gold-btn link-btn", href: cfg.checkoutUrl, target: "_blank", rel: "noopener noreferrer" }, "Buy Pro"));
    else actions.append(btn("Buy Pro — not available yet", "gold-btn", () => {}, { disabled: true, "aria-disabled": "true" }));
    if (cfg.sponsorUrl) actions.append(h("a", { class: "ghost-btn link-btn", href: cfg.sponsorUrl, target: "_blank", rel: "noopener noreferrer" }, "Sponsor HabitForge"));
    else actions.append(btn("Sponsor page — not available yet", "ghost-btn", () => {}, { disabled: true, "aria-disabled": "true" }));
    if (cfg.crypto.enabled && cfg.crypto.wallets.length) {
      support.append(h("p", { class: "meta" }, `Crypto payment${cfg.crypto.provider ? " via " + cfg.crypto.provider : ""}: send only to the addresses below, on the stated network.`),
        h("ul", { class: "feature-list" }, cfg.crypto.wallets.map((w) =>
          h("li", {}, `${w.currency} (${w.network}): ${w.address}`))));
    } else {
      actions.append(btn("Crypto payment — not available yet", "ghost-btn", () => {}, { disabled: true, "aria-disabled": "true" }));
      support.append(h("p", { class: "meta" }, "No sponsor page, checkout, crypto provider, or wallet address is configured yet, so there is currently no way to pay — and no address to send anything to. If someone elsewhere claims to collect payment for HabitForge, treat it as a scam until the details appear here and on the project page."));
    }
    support.append(actions,
      h("p", { class: "meta" }, "Project page: ",
        h("a", { href: REPO_URL, target: "_blank", rel: "noopener noreferrer" }, REPO_URL)));
    root.append(support);
  }

  function renderGuide(root) {
    const wrap = h("div", { class: "guide card" });
    wrap.append(h("h2", { style: "margin-top:0" }, "Quick start"));
    wrap.append(h("ol", { class: "steps" },
      h("li", {}, "On Today, tap the gold circle when a habit is done."),
      h("li", {}, "Tap New habit to create your own — only a name is required; every other setting has a sensible default."),
      h("li", {}, "Tap a habit name to see its streak and statistics. Use Rest day for planned pauses; it never breaks a streak.")));
    wrap.append(h("div", { class: "empty-actions", style: "justify-content:flex-start" },
      btn("Create a habit", "primary-btn", () => openHabitEditor(null)),
      btn("Go to Today", "ghost-btn", () => navigate("today"))));
    wrap.append(h("p", {}, "HabitForge is an installable Android and Windows app by A.R.J. It works offline, needs no account, and keeps your data on your device."));
    wrap.append(h("nav", { class: "guide-contents", "aria-label": "Guide contents" },
      window.HabitForgeGuide.map((section, i) => h("a", { href: "#guide-" + i }, section.title))));
    window.HabitForgeGuide.forEach((section, i) => {
      wrap.append(h("h2", { id: "guide-" + i }, section.title));
      for (const para of section.body) wrap.append(h("p", {}, para));
    });
    wrap.append(h("p", {}, h("a", { href: REPO_URL, target: "_blank", rel: "noopener noreferrer" }, "Open the HabitForge project page")));
    root.append(wrap);
  }

  function settingRow(title, desc, control) {
    return h("div", { class: "setting-row" },
      h("div", {}, h("strong", {}, title), h("p", {}, desc)), control);
  }
  function switchBtn(value, label, onchange) {
    const b = btn("", "switch", () => { onchange(b.getAttribute("aria-checked") !== "true"); },
      { role: "switch", "aria-checked": value ? "true" : "false", "aria-label": label });
    return b;
  }

  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = h("a", { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function renderSettings(root) {
    const s = state.settings;
    const card = h("section", { class: "card" });
    card.append(
      settingRow("Notifications", "Remind me once per due, unfinished habit at its reminder time.",
        switchBtn(s.notifications, "Notifications", async (v) => {
          if (v && "Notification" in window && Notification.permission === "default") {
            try { await Notification.requestPermission(); } catch { /* optional */ }
          }
          if (v && "Notification" in window && Notification.permission === "denied") {
            s.notifications = false; save(); render();
            toast("Notifications are blocked for HabitForge in system settings. Reminders will still appear inside the app.");
            return;
          }
          s.notifications = v; save(); render();
          toast(v ? "Notifications on. Set a reminder time on each habit (Edit habit → More options)." : "Notifications off.");
        })),
      settingRow("Completion sound", "Play a short tone when a habit is completed.",
        switchBtn(s.sound, "Completion sound", (v) => { s.sound = v; save(); render(); })),
      settingRow("Confirm deletions", "Ask before deleting habits and goals.",
        switchBtn(s.confirmDelete, "Confirm deletions", (v) => { s.confirmDelete = v; save(); render(); })),
      settingRow("Week starts on Monday", "Turn off to start weeks on Sunday.",
        switchBtn(s.weekStartsOn === 1, "Week starts on Monday", (v) => { s.weekStartsOn = v ? 1 : 0; save(); render(); })));
    root.append(card);

    const data = h("section", { class: "card", style: "margin-top:14px" },
      h("h2", { class: "section", style: "margin-top:0" }, "Backup and data"),
      h("p", { class: "meta" }, "Your data lives only on this device. Export a backup before changing devices or reinstalling."),
      h("div", { class: "card-actions" },
        btn("Export JSON backup", "gold-btn", () =>
          download(`habitforge-backup-${Core.todayKey()}.json`, JSON.stringify(Core.exportState(state), null, 2), "application/json")),
        btn("Export CSV", "ghost-btn", () =>
          download(`habitforge-checkins-${Core.todayKey()}.csv`, Core.exportCsv(state), "text/csv"))));
    const file = h("input", { type: "file", accept: ".json,application/json", "aria-label": "Import JSON backup", style: "margin-top:14px;max-width:100%" });
    file.addEventListener("change", async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      try {
        if (f.size > Core.LIMITS.importBytes) throw new Error("The backup file is too large (2 MB limit).");
        const imported = Core.parseImport(await f.text());
        confirmAction(`Replace current data with this backup (${imported.habits.length} habits)? Export a backup first if unsure.`, () => {
          const pro = state.pro; state = imported; state.pro = pro; state.settings.onboarded = true; detailHabitId = null; save(true); render(); toast("Backup imported.");
        }, true, { confirm: "Replace my data", cancel: "Keep my data" });
      } catch (err) { toast(err.message || "Import failed."); }
      file.value = "";
    });
    data.append(h("label", { style: "margin-top:8px" }, h("span", {}, "Import a JSON backup (replaces current data)"), file));
    data.append(h("h3", { class: "danger-head" }, "Start over"),
      h("p", { class: "meta" }, "Restore sample habits replaces everything with the three sample habits. Delete all data removes every habit, check-in, and goal and leaves the app empty. Export a backup first if you may want your data back."),
      h("div", { class: "card-actions", style: "margin-top:10px" },
      btn("Restore sample habits", "danger-btn", () => confirmAction("Replace all current data with the three sample habits?", () => {
        const pro = state.pro; state = Core.defaultState(); state.pro = pro; state.settings.onboarded = true; save(true); render(); toast("Sample habits restored.");
      }, true, { confirm: "Replace my data", cancel: "Keep my data" })),
      btn("Delete all data", "danger-btn", () => confirmAction("Delete every habit, check-in, and goal on this device? This cannot be undone.", () => {
        state = Core.normalizeState({ habits: [], goals: [], checkins: {}, pro: state.pro, settings: { ...state.settings, onboarded: true } });
        save(true); render(); toast("All data deleted.");
      }, true, { confirm: "Delete everything", cancel: "Keep my data" }))));
    root.append(data);
    const about = h("section", { class: "card", style: "margin-top:14px" },
      h("h2", { class: "section", style: "margin-top:0" }, "About"),
      h("p", { class: "meta" }, "HabitForge 1.0.0 · FORGE · Copyright (c) A.R.J. All rights reserved. Installable on Android and Windows; works fully offline after installation."),
      h("p", { class: "meta" }, "Project page: ",
        h("a", { href: REPO_URL, target: "_blank", rel: "noopener noreferrer" }, REPO_URL)));
    // Install must be reachable on phones too, where the rail button is hidden.
    const installHere = btn("Install app", "gold-btn", () => promptInstall());
    installHere.hidden = !installPrompt;
    installHere.id = "installBtnSettings";
    about.append(h("div", { class: "card-actions" }, installHere,
      btn(Core.entitlements(state).plan === "pro" ? "Pro is active — view Pro and support" : "Free plan — view Pro and support",
        "ghost-btn", () => navigate("pro"))));
    root.append(about);
  }

  /* ---------- Modals (Back / Close / Escape / unsaved confirm) ---------- */
  function openModal(title, body, foot, isDirty) {
    const previouslyFocused = document.activeElement;
    const back = h("div", { class: "modal-back" });
    const modal = h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": title });
    const close = btn("✕", "icon-btn", () => closeModal(), { "aria-label": "Close" });
    modal.append(h("div", { class: "modal-head" }, h("h2", {}, title), close), body);
    if (foot) modal.append(h("div", { class: "modal-foot" }, foot));
    back.append(modal);
    back.addEventListener("pointerdown", (e) => { if (e.target === back) closeModal(); });
    $("#modalRoot").append(back);
    const entry = { back, isDirty: isDirty || (() => false), previouslyFocused };
    modalStack.push(entry);
    try { history.pushState({ view, modal: true }, ""); } catch { /* ignore */ }
    const first = modal.querySelector("input,select,textarea,button:not([aria-label='Close'])") || close;
    setTimeout(() => first.focus(), 30);
    return entry;
  }
  function closeModal(fromPopstate = false) {
    const entry = modalStack[modalStack.length - 1];
    if (!entry) return;
    if (entry.isDirty()) {
      // Unsaved-changes confirmation replaces the dirty check once.
      entry.isDirty = () => false;
      confirmAction("You have unsaved changes. Discard them?", () => {
        modalStack.pop(); entry.back.remove(); goBack();
        if (entry.previouslyFocused) entry.previouslyFocused.focus();
      }, true, { confirm: "Discard changes", cancel: "Keep editing" });
      return;
    }
    modalStack.pop();
    entry.back.remove();
    if (entry.previouslyFocused && entry.previouslyFocused.focus) entry.previouslyFocused.focus();
    if (!fromPopstate) goBack();
  }
  function forceCloseModal() {
    const entry = modalStack.pop();
    if (entry) { entry.back.remove(); goBack(); }
  }
  function confirmAction(message, action, always = false, labels = {}) {
    if (!always && !state.settings.confirmDelete) { action(); return; }
    const body = h("p", {}, message);
    const foot = [
      btn(labels.cancel || "Cancel", "ghost-btn", () => closeModal()),
      btn(labels.confirm || "Confirm", "primary-btn", () => { forceCloseModal(); action(); })
    ];
    openModal("Please confirm", body, foot);
  }

  function field(labelText, control, full = false) {
    return h("label", { class: full ? "full" : "" }, h("span", {}, labelText), control);
  }
  function selectEl(options, value) {
    const sel = h("select", {}, options.map(([v, label]) => h("option", { value: v }, label)));
    sel.value = value;
    return sel;
  }

  function openHabitEditor(habit) {
    const isNew = !habit;
    const draft = habit ? { ...habit, weekdays: [...habit.weekdays] } : {
      name: "", type: "binary", schedule: "daily", weekdays: [1, 2, 3, 4, 5], category: "Health",
      target: 1, unit: "", weeklyTarget: 3, intervalDays: 2, graceDays: 1, cue: "",
      reminderTime: "", startDate: Core.todayKey()
    };
    let dirty = false;
    const mark = () => { dirty = true; };
    const name = h("input", { value: draft.name, maxlength: "80", placeholder: "e.g. Read 20 minutes", oninput: mark });
    const type = selectEl([["binary", "Yes / no"], ["count", "Count (steps, pages…)"], ["duration", "Duration (minutes)"], ["avoid", "Avoid something (no smoking…)"]], draft.type);
    const schedule = selectEl([["daily", "Every day"], ["weekdays", "Specific weekdays"], ["weekly", "Times per week"], ["interval", "Every N days"]], draft.schedule);
    const category = h("input", { value: draft.category, maxlength: "40", list: "catList", oninput: mark });
    const catList = h("datalist", { id: "catList" }, Core.DEFAULT_CATEGORIES.map((c) => h("option", { value: c })));
    const target = h("input", { type: "number", min: "0.01", step: "any", value: String(draft.target), oninput: mark });
    const unit = h("input", { value: draft.unit, maxlength: "24", placeholder: "steps, pages, minutes…", oninput: mark });
    const weekly = h("input", { type: "number", min: "1", max: "7", value: String(draft.weeklyTarget), oninput: mark });
    const interval = h("input", { type: "number", min: "2", max: "30", value: String(draft.intervalDays), oninput: mark });
    const grace = selectEl([["0", "0 — strict"], ["1", "1 grace day"], ["2", "2 grace days"], ["3", "3 grace days"]], String(draft.graceDays));
    const cue = h("input", { value: draft.cue, maxlength: "160", placeholder: "After lunch, after waking up…", oninput: mark });
    const reminder = h("input", { type: "time", value: draft.reminderTime, oninput: mark });
    const start = h("input", { type: "date", value: draft.startDate, oninput: mark });
    [type, schedule, grace].forEach((el) => el.addEventListener("change", mark));
    const dayNames = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
    const selectedDays = new Set(draft.weekdays);
    const weekdayRow = h("div", { class: "weekday-row", role: "group", "aria-label": "Weekdays" },
      dayNames.map((label, d) => btn(label, "", (e) => {
        mark();
        if (selectedDays.has(d)) selectedDays.delete(d); else selectedDays.add(d);
        e.currentTarget.setAttribute("aria-pressed", selectedDays.has(d) ? "true" : "false");
      }, { "aria-pressed": selectedDays.has(d) ? "true" : "false", "aria-label": label })));
    // Progressive disclosure: a new user sees name, tracking type, schedule,
    // and only the fields those choices need. Optional settings live under
    // one clearly labelled "More options" section with sensible defaults.
    const typeHint = h("p", { class: "field-hint full", "aria-live": "polite" });
    const targetField = field("Daily target", target);
    const unitField = field("Unit", unit);
    const weeklyField = field("Times per week", weekly);
    const intervalField = field("Repeat every (days)", interval);
    const weekdayField = h("label", { class: "full" }, h("span", {}, "Which days?"), weekdayRow);
    const more = h("details", { class: "more-options full" },
      h("summary", {}, "More options: cue, reminder, grace days, start date"),
      h("div", { class: "form-grid", style: "margin-top:14px" },
        field("Cue — when will you do it? (optional)", cue, true),
        field("Reminder time (optional)", reminder),
        field("Grace days — misses forgiven before the streak breaks", grace),
        field("Start date", start)));
    if (habit && (habit.cue || habit.reminderTime || habit.graceDays !== 1)) more.open = true;
    const TYPE_HINTS = {
      binary: "Yes / no: tap the circle on Today when it is done.",
      count: "Count: enter a number each day, for example 8000 steps. Reaching the target completes the day.",
      duration: "Duration: enter minutes each day, for example 20 minutes of reading.",
      avoid: "Avoid: tap the circle on Today for each day you avoided it, for example no smoking."
    };
    const syncFields = () => {
      const counted = type.value === "count" || type.value === "duration";
      targetField.hidden = !counted;
      unitField.hidden = !counted;
      weekdayField.hidden = schedule.value !== "weekdays";
      weeklyField.hidden = schedule.value !== "weekly";
      intervalField.hidden = schedule.value !== "interval";
      typeHint.textContent = TYPE_HINTS[type.value];
      if (type.value === "duration" && !unit.value) unit.value = "minutes";
    };
    [type, schedule].forEach((el) => el.addEventListener("change", syncFields));
    const body = h("div", { class: "form-grid" },
      h("p", { class: "field-hint full" }, isNew
        ? "Only a name is required. Everything else has a sensible default you can change later with Edit habit."
        : "Change anything below, then save."),
      field("Habit name", name, true), catList,
      field("How do you track it?", type), field("How often?", schedule),
      typeHint,
      targetField, unitField, weeklyField, intervalField, weekdayField,
      field("Category", category),
      more);
    syncFields();
    const saveBtn = btn(isNew ? "Create habit" : "Save changes", "primary-btn", () => {
      const raw = {
        id: habit ? habit.id : Core.uid("h"), name: name.value, type: type.value, schedule: schedule.value,
        weekdays: [...selectedDays], category: category.value, target: Number(target.value), unit: unit.value,
        weeklyTarget: Number(weekly.value), intervalDays: Number(interval.value), graceDays: Number(grace.value),
        cue: cue.value, reminderTime: reminder.value, startDate: start.value,
        archived: habit ? habit.archived : false,
        createdAt: habit ? habit.createdAt : Date.now(),
        sortOrder: habit ? habit.sortOrder : state.habits.length
      };
      const clean = Core.normalizeHabit(raw, new Set(state.habits.filter((x) => !habit || x.id !== habit.id).map((x) => x.id)));
      if (!clean) { toast("Give the habit a name first."); name.focus(); return; }
      if (schedule.value === "weekdays" && !selectedDays.size) { toast("Pick at least one weekday."); return; }
      if (habit) state.habits = state.habits.map((x) => (x.id === habit.id ? clean : x));
      else { state.habits.push(clean); state.settings.onboarded = true; }
      dirty = false;
      save(true);
      forceCloseModal();
      render();
      toast(isNew ? "Habit created. Tap its circle on Today when it is done." : "Habit saved.");
    });
    openModal(isNew ? "New habit" : "Edit habit", body,
      [btn("Back", "ghost-btn", () => closeModal()), saveBtn], () => dirty);
  }

  function openGoalEditor(goal) {
    let dirty = false;
    const mark = () => { dirty = true; };
    const title = h("input", { value: goal ? goal.title : "", maxlength: "80", placeholder: "Reach a 30-day streak", oninput: mark });
    const habitSel = selectEl([["", "All habits"], ...state.habits.map((x) => [x.id, x.name])], goal ? goal.habitId : "");
    const metric = selectEl([["streak", "Current streak (days)"], ["total", "Total completions"], ["rate30", "Completion % over 30 days"]], goal ? goal.metric : "streak");
    const target = h("input", { type: "number", min: "1", step: "any", value: String(goal ? goal.target : 30), oninput: mark });
    const deadline = h("input", { type: "date", value: goal ? goal.deadline : "", oninput: mark });
    [habitSel, metric].forEach((el) => el.addEventListener("change", mark));
    const body = h("div", { class: "form-grid" },
      h("p", { class: "field-hint full" }, "The goal updates automatically from your check-ins. “All habits” uses your best streak, all completions, or the average 30-day rate."),
      field("Goal title", title, true), field("Applies to", habitSel), field("Measure", metric),
      field("Target", target), field("Deadline (optional)", deadline));
    openModal(goal ? "Edit goal" : "New goal", body, [
      btn("Back", "ghost-btn", () => closeModal()),
      btn(goal ? "Save changes" : "Create goal", "primary-btn", () => {
        if (!title.value.trim()) { toast("Give the goal a title."); title.focus(); return; }
        const clean = {
          id: goal ? goal.id : Core.uid("g"), title: title.value.trim(), habitId: habitSel.value,
          metric: metric.value, target: Math.max(1, Number(target.value) || 1),
          deadline: Core.isDateKey(deadline.value) ? deadline.value : "",
          done: false, createdAt: goal ? goal.createdAt : Date.now()
        };
        state = Core.normalizeState({ ...state, goals: goal ? state.goals.map((g) => (g.id === goal.id ? clean : g)) : [...state.goals, clean] });
        dirty = false; save(true); forceCloseModal(); render(); toast("Goal saved.");
      })
    ], () => dirty);
  }

  function openNoteEditor(habit, key) {
    const entry = (state.checkins[habit.id] || {})[key];
    let dirty = false;
    const note = h("textarea", { rows: "4", maxlength: "280", placeholder: "One line about today…", oninput: () => { dirty = true; } });
    note.value = entry ? entry.note : "";
    openModal(`Note — ${habit.name} (${key})`, h("div", {}, field("Note", note, true)), [
      btn("Back", "ghost-btn", () => closeModal()),
      btn("Save note", "primary-btn", () => {
        const current = (state.checkins[habit.id] || {})[key];
        if (current) setCheckin(habit, key, { ...current, note: note.value.trim() });
        else if (note.value.trim()) setCheckin(habit, key, { status: "partial", value: 0, note: note.value.trim() });
        dirty = false; forceCloseModal(); render(); toast("Note saved.");
      })
    ], () => dirty);
  }

  function openDayEditor(key) {
    const due = state.habits.filter((x) => !x.archived && Core.isScheduled(x, key));
    const body = h("div", {});
    if (!due.length) body.append(h("p", { class: "meta" }, "No habits were scheduled on this day."));
    else body.append(h("div", { class: "grid", style: "grid-template-columns:1fr" },
      due.map((habit) => habitCard(habit, key, true, { plainTitle: true }))));
    const entry = openModal(`Day ${key}`, body, [btn("Close", "gold-btn", () => closeModal())]);
    // Cards inside re-render the main view; refresh modal content after actions.
    entry.back.addEventListener("click", (e) => {
      if (e.target.closest("button") && !e.target.closest(".modal-head") && !e.target.closest(".modal-foot")) {
        setTimeout(() => { if (modalStack.includes(entry)) { forceCloseModal(); openDayEditor(key); } }, 60);
      }
    });
  }

  /* ---------- Reminders (single timer, cleaned up) ---------- */
  const fired = {};
  function checkReminders() {
    if (!state.settings.notifications) return;
    for (const habit of Core.remindersDue(state, new Date(), fired)) {
      fired[habit.id] = Core.todayKey();
      const text = `${habit.name} is due${habit.cue ? " — " + habit.cue : ""}.`;
      if ("Notification" in window && Notification.permission === "granted") {
        try { new Notification("HabitForge reminder", { body: text, icon: "icon-192.png", tag: "habit-" + habit.id }); }
        catch { toast(text); }
      } else toast(text);
    }
  }
  const reminderTimer = setInterval(checkReminders, 30000);
  const midnightTimer = setInterval(() => {
    // Re-render shortly after local midnight so "today" rolls over.
    const now = new Date();
    if (now.getHours() === 0 && now.getMinutes() === 0 && view === "today" && !modalStack.length) render();
  }, 30000);
  function cleanup() {
    clearInterval(reminderTimer);
    clearInterval(midnightTimer);
    if (saveTimer) { clearTimeout(saveTimer); save(true); }
    if (toastTimer) clearTimeout(toastTimer);
    if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null; }
  }
  window.addEventListener("pagehide", cleanup);
  document.addEventListener("visibilitychange", () => { if (document.hidden) { if (saveTimer) save(true); } else checkReminders(); });

  /* ---------- Install prompt + service worker (installed app shell) ---------- */
  let installPrompt = null;
  function syncInstallButtons() {
    $("#installBtn").hidden = !installPrompt;
    const here = $("#installBtnSettings");
    if (here) here.hidden = !installPrompt;
  }
  async function promptInstall() {
    if (!installPrompt) return;
    installPrompt.prompt();
    try { await installPrompt.userChoice; } catch { /* dismissed */ }
    installPrompt = null;
    syncInstallButtons();
  }
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installPrompt = e;
    syncInstallButtons();
  });
  $("#installBtn").addEventListener("click", promptInstall);
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => { /* offline shell is progressive */ });
    });
  }

  try { history.replaceState({ view: "today" }, ""); } catch { /* ignore */ }
  render();
  checkReminders();
})();
