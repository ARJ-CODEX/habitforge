# Changelog

Official downloads: https://github.com/ARJ-CODEX/habitforge/releases

All notable changes to HabitForge are recorded here. Format follows Keep a Changelog; versions follow Semantic Versioning.

## [1.1.1] - 2026-12-17

- Back law: Back on the main screen and closing the desktop window now ask Stay or Exit first, with a clear warning when unsaved work or a running operation would be lost. Internal Back stays immediate unless a form has unsaved changes.

## [Unreleased]

## [1.1.0] - 2026-12-16

- Added a prominent Download section near the top of the README and guide with the current version, honest platform availability, official GitHub Releases link, install steps, checksum guidance, signing status, and changelog link.

- Added an opt-in contributor-credit policy for verified bug reporters, with consent, privacy, and anti-spam safeguards.



### Fixed
- Multi-tab edits are adopted/merged instead of being overwritten by a stale tab; reminder snooze/dismiss state syncs across tabs.
- Import now rolls back on storage-full, snapshots only when applied (cancelling a preview keeps the earlier undo), and reports records skipped by limits; invalid records no longer consume habit/goal budgets.
- If a recovery copy of damaged data cannot be stored, saving pauses until the damaged original is downloaded or the warning is dismissed.
- Service worker installs even if a binary icon is missing; pages are network-first with offline fallback. Narrow-screen and large-font overflow hardening.
- Grace days now forgive consecutive misses and are replenished by a completion (previously consumed for the whole streak).
- Times-per-week habits are judged by the week in rates, strength, Today summary, calendar, heatmap, and reminders (a perfect 3x/week habit no longer shows about 43%).
- Future days and days before a habit's start date can no longer be checked in; future entries no longer inflate statistics; rates show 100% only when complete.
- Compact check-in storage/backup format (legacy backups still import) so years of history fit device storage and every export stays re-importable; import limit raised to 20 MB with a newer-version guard.
- Damaged stored data is preserved with a visible warning instead of being silently overwritten; storage-full save failures show a persistent warning.
- CSV export neutralises spreadsheet formula injection; prototype-polluting ids are rejected; long names no longer split emoji.
- Day rollover now handles waking after sleep and time-zone travel while open, not only the midnight minute.

### Added
- Import preview with merge-or-replace, automatic pre-import snapshot, and undo (also in Settings).
- Undo for habit/goal deletion, check-in removal, sample removal, and delete-all.
- Reminder banner with Done / Snooze 1 hour (max 3/day) / Dismiss today, persisted across restarts; Android system-scheduled reminders for the next 14 days via Capacitor.
- Starter habit templates and a daily note (Today and calendar days), included in backups and CSV.
- Definitions section in the in-app guide and GUIDE.md (day, done, partial, missed, rest/skip, grace, weekly judging, quantities).

### Added
- Pro and support path: dedicated **Pro** screen with current-plan status and a clear free-versus-Pro comparison (free remains the complete app — habits, streaks, calendar, statistics, goals, reminders, backup/export). Pro adds advanced cross-habit insights in Statistics and a 52-week habit heatmap, gated by a `FEATURES`/`entitlements()` feature-flag architecture in `core.js`.
- License-key activation (`HF-PRO-XXXX-XXXX-XXXX-XXXX`) with honest local-only validation (format + checksum, offline, no server/account, explicitly not copy protection); only the key's last group and a fingerprint are stored, backups never carry the license, and removing it never touches habit data.
- Sponsor/checkout/crypto support placeholders driven by an empty `SUPPORT_CONFIG`: buttons render disabled as "not available yet", no payment is taken, and no wallet address or provider is invented until A.R.J supplies real public details. README, GUIDE, and the in-app guide document the free/Pro split and the not-yet-buyable status.

### Changed
- Usability pass: first-run welcome explaining the sample habits (create your own, keep them, or remove them and start empty); helpful empty states with a clear next action on Today, Habits, Calendar, Statistics, and Goals; one primary action per screen ("New habit" only on Today/Habits, "New goal" on Goals); habit editor shows only the fields the chosen type/schedule need, with cue/reminder/grace/start date under "More options"; plainer labels (Stats, Edit habit, Add note, Save, "+5 minutes"); habit names open progress; slimmer Today summary and habit cards; confirmation dialogs name the action (Delete habit, Discard changes, Keep editing); Install app is reachable from Settings on phones; 44px minimum touch targets; guide gains a quick start and contents links.
- Fixed "All habits" goals: streak uses the best current streak and 30-day rate uses the average across active habits (previously always zero).
- Credits: A.R.J is the only author/credit; project page https://github.com/ARJ-CODEX/habitforge added to README, GUIDE, in-app Guide, Settings About, and package metadata.

### Changed
- Redesigned the HabitForge icon as one fused mark: streak flame with a gold check core rising from a calendar whose day cells form a linked gold chain (today checked in red), in FORGE glossy black/gold/red, clean flat 2D, no white, transparent outside the gold frame. Regenerated SVG, 1024/512/192 PNG, maskable 512, Apple touch 180, multi-size favicon/ICO, the embedded in-app icon, and the framing proof (docs/icon-framing.png).

## [1.0.0] - 2026-12-16

### Added
- Installable Android app (Capacitor) with APK workflow and launcher icons.
- Installable Windows app (Electron) with NSIS installer and portable executable workflow; sandboxed renderer, context isolation, single instance, validated IPC.
- Habits with binary/count/duration/avoid types, targets and units, daily/weekday/weekly/interval schedules, cues, categories, reminder times, archiving.
- Forgiving streaks with grace days and rest/skip days, habit-strength score, milestones, goals.
- Today flame-ring summary, calendar with day correction, 26-week heatmaps, statistics with weekday charts.
- Reminders via notifications with in-app fallback; JSON backup/import with hostile-data validation; CSV export.
- Distinct chain-menu navigation with Back/Close/Escape/browser-back handling and unsaved-change confirmations.
- Complete in-app guide and GUIDE.md; FORGE black/gold/red identity; distinct fused streak-flame/check/calendar-chain icon in all required sizes and formats.
- Heavy automated tests: core logic, hostile imports, large workloads, packaging and brand checks, plus Chromium interaction tests.
