# Changelog

Official downloads: https://github.com/ARJ-CODEX/habitforge/releases

All notable changes to HabitForge are recorded here. Format follows Keep a Changelog; versions follow Semantic Versioning.

## [Unreleased]

## [1.2.3] - 2026-12-29

### Changed
- HabitForge is now completely free for everyone: the Pro plan, license-key activation, checkout placeholder, and every feature lock were removed. Advanced cross-habit insights and the 52-week heatmap are included for all users, and the former Pro screen is now a Support screen. Existing habits and history are unchanged.

## [1.2.2] - 2026-12-28

### Fixed
- CSV import no longer truncates daily notes to 280 characters; daily notes keep their full 500-character limit, so an exported CSV re-imports without losing note text.
- The Goals view no longer freezes with many goals and habits: each goal metric is computed directly and shared across goals in one render instead of running full statistics per goal.
- The documented Android build chain (`npm run sync`) now generates the Android project on a fresh clone and always applies the offline patch (no INTERNET permission, backup off, home-screen widget, version stamp); CI uses the same chain.

## [1.2.1] - 2026-12-28

### Fixed
- CSV import of very large files (200,000 rows) no longer fails when creating a counted habit; the target is computed without spreading every value.
- Importing CSV history from before an every-N-days habit's start date no longer shifts its scheduled days; the interval anchor is preserved.
- A snoozed reminder notifies again when the snooze expires instead of only reappearing silently.
- The CSV import preview now warns before importing when check-ins or daily notes exceed the per-habit limit and the oldest would not be kept.
- The Android home-screen widget declares a size that fits its four habit rows.

## [1.2.0] - 2026-12-27

### Added
- Android home-screen widget with one-tap check-in: up to four habits due today with streaks, check-ins queued on the phone and applied (idempotently, never over a rest day) when HabitForge next opens, tap again to cancel a queued check-in, and a stale widget that asks you to open the app instead of checking in the wrong day. Free for everyone.
- Habit links in Statistics, free for everyone: plain-language patterns between habits over the last 90 finished days with actual day counts, shown only with at least 14 comparable days and a real difference, always labelled a pattern rather than proof of cause.
- CSV import with preview: header aliases, comma/semicolon/tab and quoted fields, new versus name-matched habits, duplicates inside the file and against current data counted and skipped, conflicts resolved by your choice (keep mine or CSV wins), invalid rows listed with reasons, pre-import snapshot and undo like JSON import.
- Up to four reminders per habit per day, each with its own snooze/dismiss and Android system scheduling, plus cue chaining: a habit chained after another appears under "Next in your chain" on Today as soon as the first is done. Existing single reminders keep working unchanged.
- Shareable progress card: a PNG of totals and the longest streak drawn on the device with a preview before sharing or downloading; notes are never included and nothing is sent by the app.

## [1.1.4] - 2026-12-27

- Removed the standalone author-credit text from the interface; the © A.R.J line under the A.R.J link icons remains. Service worker cache updated.

## [1.1.3] - 2026-12-26

- Added the A.R.J link icons (GitHub, A.R.J apps home, and coffee donate) in the menu/sidebar and fixed bottom footer where the layout allows, with the official donate page for voluntary support.

## [1.1.2] - 2026-12-22

### Fixed
- A check-in deleted in another tab is no longer brought back by this tab: multi-tab merge and Undo now compare check-ins at the whole-second precision storage actually keeps, so an untouched entry whose in-memory timestamp carries milliseconds is not mistaken for a local edit. Undoing the last import now restores future-dated daily notes from the pre-import snapshot (for example after date-line travel) instead of dropping them; importing a backup file still drops future-dated notes.
- Daily notes already stored are no longer deleted after westward date-line travel or a clock rollback: the future-date cutoff now applies only when a note is created or imported, never when existing data is loaded, saved, merged, undone, or exported. Weekly completion rates now exclude rest/skip days as the guide states. Merging a backup at the habit limit drops goals linked to habits that did not fit (and reports them) instead of silently turning them into "All habits" goals; dangling goals in a backup are likewise dropped and counted in the import preview.
- A second other-tab change held while an editor is open now merges with the first held change instead of replacing it, so rapid edits from three or more tabs are not lost. The Day Editor refreshes after a nested note/check-in editor closes; the reminder banner no longer rebuilds (and steals focus) every 30 seconds when nothing changed; empty habit/goal targets are rejected instead of saving the minimum clamp; streak labels say weeks for weekly habits in the Today hero, goals, and advanced insights.
- Back/exit now warns while an export or import operation is still running, and a dead guide-backdrop check was removed. Habit detail is a real history entry so Back returns to the list; a day rollover no longer resets a calendar month you browsed to; the programmatic-Back suppression is per-press so it cannot swallow a later real Back. The README names the real Android workflow artifact (`HabitForge-Android-unsigned-test-build`), and the Android adaptive-icon foreground now keeps artwork inside the 61% safe zone over a glossy-black background so launcher masks do not crop it.
- Data written by a newer HabitForge version in another tab now pauses saving in this tab too, instead of only showing a message while the next save overwrote the newer data and stripped its new fields; statistics also refresh after a held other-tab change merges during a save instead of serving pre-merge numbers.
- A habit whose imported id matches an Object.prototype name (toString, valueOf, hasOwnProperty, and similar) no longer loses its check-ins: they were written onto the inherited function, showed as done, and vanished on reload and in merges; check-in containers are now null-prototype and recording a check-in checks for an own entry. Data written by a newer HabitForge version is no longer called damaged or overwritten by the first save: saving pauses, the warning asks you to update HabitForge to open it, and dismissing the warning confirms before permanently deleting the newer-version data.
- A queued other-tab change now merges against the value it replaced instead of the already-advanced local state, so a save made after the other tab's write but before its event arrives is no longer lost; Back followed by Discard no longer walks an extra history entry into the previous view (and Keep editing restores the editor's entry); an import whose pre-import snapshot cannot be saved now also stops when only goals or daily notes would be lost, not just habits or check-ins.
- Android reminder scheduling failures (for example a revoked exact-alarm permission) are now reported once instead of failing silently; shared export copies no longer pile up in the Android cache (earlier copies are removed at the next export, a cancelled export removes its temporary copy immediately and says so); data written by a newer HabitForge version is refused and quarantined instead of being stripped by an older build and overwritten on the next save; future-dated daily notes are dropped and cannot be created; daily-note merges keep the newer edit instead of always keeping the current device's note.
- Guide contents and the skip link no longer push fragment history entries whose Back press reset the view to Today; a held other-tab change now merges before any editor save writes, so it cannot be overwritten and then lost by the other tab's next save; a damaged-data recovery copy stays downloadable after reload instead of being orphaned, dismissing it deletes the copy, and dismissing when no copy could be stored asks before overwriting the only damaged original.
- Android Auto Backup is disabled with extraction/backup rules excluding all app data, matching the on-device-only promise; weekly progress, streaks, strength, and the Today hero no longer count future or pre-start check-ins from an import; multi-tab sync is a three-way merge against the last shared state so deletions stay deleted, and a held other-tab change is applied before Delete all, Replace, or Undo instead of merging deleted data back in; a denied Android notification permission now reports blocked instead of "Notifications on".
- Imported grace days of 4-7 are offered in the habit editor instead of silently resetting to 0 on save; a check-in with an unknown status in a backup is skipped (and counted in the import preview) instead of being fabricated as done; Windows reminders now go through the desktop notification bridge with the correct AppUserModelID instead of the unused bridge and web Notification path; a midnight day rollover while a modal is open re-renders the new day when the modal closes instead of leaving yesterday's view behind it.
- Undoing the last import from Settings now always confirms first and warns that edits made since the import will be lost; fast repeated quick-add taps in the Day Editor build on the live value instead of the render-time value; the CSV formula guard also covers Unicode whitespace and invisible marks before a formula trigger; a change saved in another tab no longer replaces unsaved habit definitions or settings — it is held while an editor is open and merged around the local save.
- Grace days now bridge a missed yesterday while today is still pending (daily and weekly), instead of showing a zero streak until today is completed; dismissing the Discard confirmation with Escape, backdrop, or Back restores the unsaved-changes warning like "Keep editing" does; Android native reminders schedule the nearest 60 occurrences across all habits and warn when later reminders exceed that cap instead of silently dropping them; the Windows shell only ever loads its bundled page, so a dropped HTML file cannot run inside it.
- Compact backup rows omit the empty-note placeholder, so a maximum-scale backup (200 habits x 3650 days) stays under the 20 MB import limit and re-imports; older backups with the placeholder still import.
- Compact check-ins with the default done value reload as complete instead of value 0; weekly grace forgives the configured number of consecutive missed weeks in current and best streaks; Day Editor actions refresh in place instead of adding a browser-history entry per operation.
- Undo now preserves edits made while the Undo message is visible (three-way restore) instead of replacing all data with the pre-action snapshot; check-in timestamps keep second precision in backups so a newer same-day edit wins a merge; merging past the per-habit check-in limit reports the dropped oldest entries; deleting a habit deletes its linked goals explicitly (named in the confirmation, restored by Undo) instead of silently turning them into "All habits" goals; the Back-button popstate guard can no longer leak and swallow a later Back press.
- Undo toast is clickable again; nested modals opened from the Day Editor no longer close after 60 ms; "Keep editing" restores the unsaved-changes warning; restoring sample habits from the empty state confirms and offers undo (archived habits included).
- Android hardware Back is wired through the Capacitor App plugin; exit flushes a pending debounced save; Windows packaged (asar) asset paths resolve beside main.js; launcher icons use the padded maskable artwork so masks do not crop the frame.
- Pre-import snapshots with zero habits restore correctly; dropped old check-ins are reported in the import preview; CSV formula guard covers leading whitespace; week-start setting is consistent across weekly streaks, strength, Today summary, goals and reminders.
- Android share-sheet exports now pass the written file via `files: [uri]` instead of `url`, which Capacitor treats as plain text, so recipients get the file itself rather than a cache-path string.

## [1.1.1] - 2026-12-17

- Back law: Back on the main screen and closing the desktop window now ask Stay or Exit first, with a clear warning when unsaved work or a running operation would be lost. Internal Back stays immediate unless a form has unsaved changes.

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
