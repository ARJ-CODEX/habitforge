/* HabitForge in-app guide. Copyright (c) A.R.J. All rights reserved. */
(function (root) {
  "use strict";
  root.HabitForgeGuide = [
    { title: "Back button and exiting", body: ["Back inside the app returns to the previous screen or closes the open dialog immediately; if a form has unsaved changes, Back first asks whether to discard or keep editing. On the main (root) screen, the Android Back button and closing the desktop window ask Stay or Exit before the app closes, with a clear warning when unsaved work would be lost or an export/import operation is still running."] },
    { title: "Download", body: ["Current version: 1.2.3 (2026-12-29)", "Official downloads: GitHub Releases: https://github.com/ARJ-CODEX/habitforge/releases (tag v1.2.3)", "Version 1.2.3 is a native Android release. © A.R.J. Download HabitForge-1.2.3-android.apk from the official GitHub Releases page above; it is signed with the A.R.J Android release key. There is no Web/PWA release.", "Verify before installing", "Download only from the official GitHub Releases page above. Verify the SHA-256 checksum of every downloaded asset against SHA256SUMS published with this release before installing; checksum verification does not replace code signing. Every HabitForge feature is free for everyone, with no license key or locked features, and no payment is taken in the app. See CHANGELOG.md for version history and update notes. Back up or export your data before updating when the app provides an export option."] },
    { title: "Install HabitForge", body: [
      "HabitForge is an installable app for Android and Windows. It is not a website you need to stay online for: once installed it works fully offline and your data stays on your device.",
      "Android: install the HabitForge APK, open it, and allow notifications if you want reminders. If Android asks about installing from your browser or file manager, allow it for that one install, then you can turn the permission off again.",
      "Windows: run the HabitForge installer for a normal installed app with Start-menu entry, or use the portable executable if you prefer no installation. Windows may show a SmartScreen notice for unsigned builds; choose More info, then Run anyway only if you obtained the file from a source you trust.",
      "You can also install HabitForge from a supporting browser using the Install app button when it appears. The installed app is the same HabitForge, with its own icon and window."
    ]},
    { title: "First run and your first habit", body: [
      "On first run you will see three sample habits with example history and a welcome card. Create your own habit, keep the samples, or remove them and start empty. The welcome card does not return after you choose.",
      "Tap New habit. Only a name is required. Choose how you track it (yes/no, a count such as 8000 steps, a duration such as 20 minutes, or avoiding something) and how often; the editor then shows only the fields those choices need. Optional cue, reminder, grace days, and start date are under More options.",
      "Add a cue such as After lunch. A specific cue makes a habit easier to start than a vague intention.",
      "Set up to four reminder times if you want them, and optionally chain this habit after another one. Reminders only fire for habits that are due and not yet done."
    ]},
    { title: "Schedules, targets, and units", body: [
      "Every day: the habit is due daily. Specific weekdays: due only on the days you pick, for example Monday, Wednesday, and Friday. Times per week: complete it any days of the week, for example 4 times per week. Every N days: due on a repeating interval from the start date.",
      "Count and duration habits have a target and a unit. Enter your value on the Today screen; reaching the target completes the day, and partial progress is shown on the progress bar."
    ]},
    { title: "Streaks, grace days, and rest days", body: [
      "Your streak counts completed scheduled days. Today never breaks a streak before the day is over.",
      "Grace days forgive occasional misses: with 1 grace day, one missed scheduled day does not break the chain, but it does not add to the count either. Research on habit formation shows a single missed day does not undo progress, so HabitForge does not punish it as if it did.",
      "Rest and skip days are deliberate pauses for illness, travel, or planned recovery. Mark a day as Rest from the habit card; rest days never break a streak and are excluded from completion rates.",
      "Habit strength (0 to 100) rises with each completion and decays gently after misses, so long-term progress is visible even after a bad week."
    ]},
    { title: "What counts: definitions", body: [
      "A day is your local calendar day, midnight to midnight where you are. History is stored by calendar date, so travelling across time zones never moves a past check-in; if you cross midnight or change time zone while the app is open, Today rolls over by itself. Future days cannot be checked in, and days before a habit's start date cannot either — move the start date earlier in Edit habit if you need to backfill.",
      "Done means the target was reached (for yes/no and avoid habits, tapping the circle). Partial progress is shown but does not count as done for streaks or rates. A missed day is a scheduled day that ended without done, rest, or skip. Rest and skip are the same deliberate pause: they never break a streak and are excluded from rates, but they also do not add to the streak. Grace days forgive that many consecutive missed scheduled days; completing a day replenishes them, and grace days never add to the count.",
      "Times-per-week habits are judged by the week (Monday to Sunday in streaks): individual days are never misses, the card shows this week's progress, once the weekly target is met the habit no longer counts against Today and no reminder fires, and completion rates compare completions with the expected number for the period — a perfect 3-times-a-week habit is 100 percent. Rates never show 100 percent unless every counted day was done.",
      "Count and duration habits store one total per day: type the day's total, or use the quick-add button to add to it several times a day. Duration targets are in the unit you set (minutes by default). Values above the target are kept; progress simply caps at full. Avoid habits count each day you tap the circle as a successful day; a lapse is just a day left untapped (or marked rest if it was planned).",
      "Starter templates in the New habit editor fill in sensible settings for common habits; everything stays editable. The daily note on Today (and on any calendar day) is one short note per day, included in backups and CSV export."
    ]},
    { title: "Calendar and heatmap", body: [
      "The Calendar shows every habit for each day: gold for done, grey for rest, red for a missed scheduled day. Tap any day to review or correct its check-ins, including past days.",
      "Each habit also has a heatmap of roughly the last six months. Darker red means partial progress; gold means completed; grey means rest."
    ]},
    { title: "Statistics and goals", body: [
      "Statistics show current and best streaks, habit strength, completion rates for 7, 30, and 90 days, totals, and which weekdays work best for you. Habit links, free for everyone, explains patterns between habits in plain language over the last 90 finished days, with the actual day counts, only when there are enough comparable days — a pattern to notice, never proof that one habit causes the other. Create progress card makes a shareable PNG of your totals and longest streak on this device, with a preview first; notes are never included.",
      "Goals track a streak, a total number of completions, or a 30-day completion rate, optionally by a deadline, for one habit or for all habits together (best streak, all completions, or average 30-day rate). Milestones at 3, 7, 14, 21, 30, 50, 66, 100, 180, and 365 days mark progress along the way."
    ]},
    { title: "Reminders, cue chaining, and the home-screen widget", body: [
      "Enable notifications in Settings, then set up to four reminder times per habit (Edit habit, More options). Each reminder fires once per due, unfinished habit per day, with its own banner offering Done, Snooze 1 hour (up to 3 snoozes per reminder), and Dismiss today; snooze and dismissal are remembered across restarts. On Android, reminders are also scheduled with the system for the next 14 days (nearest 60 occurrences across all habits; HabitForge warns if later reminders exceed that cap, and reopening it schedules more) so they can arrive while the app is closed, and completing a habit cancels its pending reminders.",
      "Cue chaining: chain a habit after another habit in Edit habit, More options. As soon as the first habit is done today, the chained habit appears under Next in your chain on Today until it is done or marked rest. Chains cannot loop.",
      "Home-screen widget (Android): long-press the home screen, choose Widgets, and add HabitForge. It shows up to four habits due today with streaks. Tap the check button to check in without opening the app — the check-in is queued on the phone and applied next time HabitForge opens, and tapping again before opening cancels it. Tap a habit name to open HabitForge. A stale widget asks you to open the app to refresh instead of checking in the wrong day. Settings can refresh the widget immediately. The widget is not available on Windows.",
      "On Android, allow the notification permission when asked; battery optimisation (Doze) can still defer a reminder, and force-stopping the app cancels scheduled reminders until you open it again. On Windows, reminders appear while HabitForge is running; allow notifications for HabitForge in system settings. If notifications are blocked, the in-app reminder banner still appears. A reminder time that falls in a daylight-saving gap fires after the gap; the repeated autumn hour does not remind twice."
    ] },
    { title: "Categories and archiving", body: [
      "Use categories such as Health, Mind, Work, and Learning to filter the Habits screen. Archive a habit you no longer track: it leaves Today but keeps its full history, and you can restore it at any time."
    ]},
    { title: "Backup, export, and import", body: [
      "In Settings, export a full JSON backup or a CSV of every check-in. Keep a backup before changing phones or reinstalling.",
      "JSON import shows a preview first — habits, check-ins, date range, goals, and daily notes in the backup versus your current data — then you choose Merge (recommended: keeps your settings and habit definitions, adds new habits, and keeps the newer check-in for the same day) or Replace. CSV import needs a header row (habit, category, date, status, value, unit, note); its preview shows new habits, habits matched by name, duplicates inside the file and against your data (skipped, never doubled), conflicts, and invalid rows, and you choose whether your current check-ins or the CSV win conflicts. A snapshot of your current data is saved on the device first for both formats, and you can undo the import from the message afterwards or in Settings. Imported files are validated and size-limited (20 MB); invalid or hostile files are rejected without changing your data, and a backup from a newer HabitForge version asks you to update first.",
      "Dates are stored as local calendar dates, so travelling across time zones does not shift your history."
    ]},
    { title: "Data safety and privacy", body: [
      "HabitForge needs no account and sends no data anywhere. Habits and check-ins are stored only on your device. Deleting the app deletes its local data, which is why regular backups matter.",
      "If stored data is ever damaged, HabitForge keeps the damaged original on the device, starts from sample habits, and shows a data-safety warning instead of silently overwriting anything. Data written by a newer HabitForge version is not treated as damaged: saving pauses so it is not overwritten, and the warning asks you to update HabitForge to open it (dismissing it asks for confirmation before deleting it). If saving fails because storage is full, a persistent warning stays on screen and your changes exist only in memory until you export a backup and free space. Deleting a habit or goal, removing samples, deleting all data, and importing can each be undone from the message that appears right after."
    ]},
    { title: "Navigation and accessibility", body: [
      "Use the chain menu to move between Today, Habits, Calendar, Stats, Goals, Support, Guide, and Settings. Empty screens always explain the next step, and each screen has one clear primary action. Every screen and dialog has a Back or Close action; Escape and the Android or browser back button work as expected.",
      "If you edit a habit or goal and try to leave with unsaved changes, HabitForge asks before discarding them. HabitForge respects reduced-motion settings, supports keyboard navigation with visible focus, and uses large touch targets."
    ]},
    { title: "Troubleshooting", body: [
      "Reminder did not arrive: check the habit is due today, unfinished, and has a reminder time; check notification permission and battery restrictions for HabitForge.",
      "Streak looks wrong: open the Calendar and check for rest days, grace days, or a schedule that excludes some weekdays. Weekly habits count completed weeks.",
      "Import failed: use a JSON backup exported by HabitForge under 20 MB, or a CSV with habit and date header columns and YYYY-MM-DD dates.",
      "App will not install: on Android, allow installs from the source app once; on Windows, confirm the file came from a trusted source before bypassing SmartScreen."
    ]},
    { title: "Free for everyone and support", body: [
      "Every HabitForge feature is free for everyone: habits, schedules, streaks with grace and rest days, calendar, 52-week heatmaps, statistics with habit links, advanced cross-habit insights, goals, up to four reminders per habit, cue chaining, the Android home-screen widget, the progress card, and JSON/CSV export plus CSV import are all included, with no account, no ads, no license key, and no locked features.",
      "Open Support in the menu to see the included-feature list. Support is entirely voluntary and never unlocks features. To support A.R.J voluntarily, tap the coffee icon in the side menu on desktop, or in Support below on phones — it opens the official donate page (arj-donate.pages.dev). If someone elsewhere claims to collect payment for HabitForge, treat it as a scam — never send money or crypto to any other address or page claiming to represent HabitForge or A.R.J."
    ]},
    { title: "About and project page", body: [
      "HabitForge. Copyright (c) A.R.J. All rights reserved.",
      "Project page: https://github.com/ARJ-CODEX/habitforge"
    ]},
    { title: "Bug reports and contributor credit", body: ["A person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the chosen display name and GitHub profile may be listed in CONTRIBUTORS.md and linked from the README or guide.", "Credit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.", "Contributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See CONTRIBUTING.md for the reporting and opt-in process."] }
  ];
})(typeof self !== "undefined" ? self : this);
