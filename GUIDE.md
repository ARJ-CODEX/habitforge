# HabitForge User Guide

HabitForge is an installable Android and Windows app. © A.R.J. It works offline, needs no account, and stores data only on your device. This guide is also available inside the app under **Guide**. Project page: https://github.com/ARJ-CODEX/habitforge

<!-- download-status:start -->
## Download

**Current version:** 1.2.2 (2026-12-28)

**Official downloads:** [GitHub Releases](https://github.com/ARJ-CODEX/habitforge/releases) (tag `v1.2.2`)

Version 1.2.2 is a native Android release. © A.R.J. Download `HabitForge-1.2.2-android.apk` from the official GitHub Releases page above; it is signed with the A.R.J Android release key. There is no Web/PWA release.

### Verify before installing

- Download only from the official GitHub Releases page above.
- Verify the SHA-256 checksum of every downloaded asset against `SHA256SUMS` published with this release before installing or running it; checksum verification does not replace code signing.
- No Pro checkout is configured in this release and no payment is taken in the app. To support A.R.J voluntarily, use the coffee icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.
- See [CHANGELOG.md](CHANGELOG.md) for version history and update notes. Back up or export your data before updating when the app provides an export option.
<!-- download-status:end -->

## 1. Install

**Android:** download the HabitForge APK, open it, and allow installs from the source app once if Android asks. Open HabitForge from the home screen and allow notifications for reminders.

**Windows:** run `HabitForge-Setup-<version>.exe` for an installed app with Start-menu entry, or `HabitForge-Portable-<version>.exe` to run without installing. For unsigned builds, SmartScreen may appear; use **More info → Run anyway** only for files from a trusted source.

You can also install from a supporting browser with the **Install app** button when it appears. Either way, HabitForge runs as an installed app with its own icon and window, fully offline.

## 2. First run and creating a habit

On first run, HabitForge shows three **sample habits** with example history and a welcome card explaining them. Choose **Create my first habit**, **Keep the sample habits**, or **Remove samples, start empty**. The welcome card does not return after you choose.

Tap **New habit**. Only a name is required. Choose how you track it (yes/no, count, duration, avoid) and how often (every day, specific weekdays, times per week, every N days); the editor shows only the extra fields those choices need, such as a target and unit for counts. Optional settings — a cue such as "After lunch", a reminder time, grace days, and the start date — are under **More options**.

## 3. Check in

On **Today**, tap the gold circle to complete a habit; tap a habit's name to see its progress, heatmap, and statistics. Count and duration habits accept a typed value or a quick increment; partial progress fills the bar and reaching the target completes the day. Use **Rest day** for planned pauses, illness, or travel, and **Note** for a one-line record.

## 4. Streaks, grace, and rest

Streaks count completed scheduled days; today never breaks a streak early. Grace days forgive occasional misses without adding to the count. Rest/skip days never break a streak and are excluded from completion rates. Habit strength (0–100) rises with completions and decays gently after misses. Weekly habits count completed weeks.

## 4a. What counts: definitions

A day is your local calendar day (midnight to midnight where you are); history is stored by calendar date, so time-zone travel never moves past check-ins, and Today rolls over if midnight or a time-zone change happens while the app is open. Future days and days before a habit's start date cannot be checked in (move the start date earlier to backfill). **Done** = target reached; **partial** progress is shown but is not done; **missed** = a scheduled day that ended without done/rest/skip; **rest/skip** are the same deliberate pause (never breaks a streak, excluded from rates, does not add to the streak). **Grace days** forgive that many *consecutive* misses and are replenished by a completion. **Times-per-week** habits are judged by the week: no day is an individual miss, the card shows weekly progress, a met target stops counting against Today and stops reminders, and rates compare completions with the expected number (perfect 3×/week = 100%). Rates show 100% only when every counted day was done. Count/duration habits store one total per day (type the total or quick-add repeatedly); over-target values are kept. Avoid habits count each tapped day as success. Starter templates in **New habit** fill editable defaults, and the **daily note** (Today or any calendar day) is one note per day, included in backups/CSV.

## 5. Calendar and heatmap

**Calendar** shows gold (done), grey (rest), and red (missed) dots per habit; tap any day to review or correct check-ins. Habit detail shows a 26-week heatmap and full statistics.

## 6. Statistics and goals

**Statistics** shows streaks, strength, last-7/30/90-day rates, totals, and 26-week heatmaps; tap a habit name for its weekday pattern. **Habit links** (free for everyone) compares finished days over the last 90 days and explains patterns in plain language — for example, how often you did one habit on days you did another, with the actual day counts. A link is only shown when there are at least 14 comparable days and a real difference, and it is a pattern to notice, never proof that one habit causes the other. Times-per-week habits are not paired day-by-day because their days off are part of the plan. **Create progress card** makes a shareable PNG image of your totals and longest streak on the device, with a preview first; notes are never included and nothing is sent anywhere until you share or download it yourself. **Goals** track a streak, total completions, or 30-day rate with an optional deadline, for one habit or for all habits together (best streak, all completions, or average 30-day rate). Milestones: 3, 7, 14, 21, 30, 50, 66, 100, 180, 365.

## 7. Reminders and cue chaining

Enable notifications in **Settings** and set up to **four reminder times** per habit (Edit habit → More options). Each reminder fires once per due, unfinished habit per day, with its own in-app banner offering **Done**, **Snooze 1 hour** (up to 3 snoozes per reminder), and **Dismiss today**; snooze/dismissal survive restarts. On Android reminders are scheduled with the system for the next 14 days (nearest 60 occurrences across all habits; HabitForge warns if later reminders exceed that cap, and reopening it schedules more) and completing a habit cancels its pending reminders; Doze/battery policy can defer delivery and force-stopping cancels scheduling until reopened. On Windows reminders appear while HabitForge runs. A reminder in a daylight-saving gap fires after the gap; the repeated autumn hour does not remind twice.

**Cue chaining:** in Edit habit → More options, chain a habit after another habit (for example, stretch after your walk). As soon as the first habit is done today, the chained habit appears under **Next in your chain** on Today until it is done or marked rest. Chains cannot loop back on themselves.

## 7a. Home-screen widget (Android)

Long-press your home screen, choose **Widgets**, and add **HabitForge**. The widget shows up to four habits due today with their streaks. Tap **✓** to check in without opening the app: the check-in is queued on the phone and applied the next time HabitForge opens (you will see a message confirming it), and tapping ✓ again before opening the app cancels the queued check-in. Tap a habit name to open HabitForge. Rest days and habits whose weekly target is already met show their state and open the app instead of checking in. If the widget's day is stale (for example after midnight or travel), it asks you to open HabitForge to refresh rather than checking in the wrong day. **Settings → Home-screen widget** can refresh it immediately. The widget is part of the Android app; it is not available on Windows.

## 8. Categories and archiving

Filter habits by category on the **Habits** screen. Archive habits you stop tracking; history is kept and they can be restored anytime. In **Settings → Start over** you can restore the sample habits or delete all data; both ask first and replace current data, so export a backup beforehand.

## 9. Backup, export, import

In **Settings**, export a JSON backup or CSV of all check-ins and daily notes. JSON import shows a preview (habits, check-ins, date range, goals, daily notes versus your current data), then **Merge** (recommended: keeps your settings and habit definitions, adds new habits, newer check-in wins per day) or **Replace**. **CSV import** accepts a file with a header row (`habit, category, date, status, value, unit, note`; comma, semicolon, or tab separated, quoted fields supported). Its preview shows new habits to create, habits matched by name, duplicates inside the file and against your data (duplicates are skipped, never doubled), conflicts, and invalid rows with reasons; you then choose **keep mine on conflicts** or **CSV wins conflicts**. New habits from CSV start on their earliest imported day; a counted habit's target is inferred from its smallest completed value and stays editable. A pre-import snapshot is saved on the device for both formats and the import can be undone afterwards or in Settings. Files are validated (20 MB limit); hostile files are rejected without changing data, and newer-version backups ask you to update first. Keep backups before changing devices. Dates are local calendar dates, safe across time zones.

## 10. Data safety

No account, no tracking, no network requirement. Data stays on the device; uninstalling deletes it, so keep backups. Damaged stored data is preserved on-device with a visible warning instead of being silently overwritten. Data written by a newer HabitForge version is not treated as damaged: saving pauses so it is not overwritten, and the warning asks you to update HabitForge to open it (dismissing it asks for confirmation before deleting it). If saving fails (storage full) a persistent warning stays until you export and free space. Deletions, delete-all, and imports can be undone from the message right after.

## 11. Navigation and accessibility

Chain menu: Today, Habits, Calendar, Stats, Goals, Pro, Guide, Settings. Each screen has one clear primary action, and empty screens explain what to do next. Back/Close buttons, Escape, and Android/browser back all work. Unsaved edits ask before discarding. Reduced motion, keyboard navigation, visible focus, and large touch targets are supported.

## 12. Troubleshooting

- **No reminder:** check due/unfinished status, reminder time, notification permission, and battery restrictions.
- **Streak looks wrong:** check the calendar for rest/grace days and schedule exclusions; weekly habits count weeks.
- **Import failed:** use a HabitForge JSON backup under 20 MB, or a CSV with a `habit` and `date` header column and `YYYY-MM-DD` dates. A newer-version backup needs a HabitForge update first.
- **Install blocked:** Android — allow installs from the source once. Windows — verify the source before bypassing SmartScreen.

## 13. Free, Pro, and support

The **free plan is the complete habit tracker**: habits, schedules, streaks with grace and rest days, calendar, 26-week heatmaps, statistics with habit links, goals, up to four reminders per habit with cue chaining, the Android home-screen widget, the progress card, and JSON/CSV export plus CSV import are included for everyone, with no account and no ads. **Pro** only adds extras on top — advanced cross-habit insights in Statistics (best weekday overall, average habit strength, most consistent habit) and a 52-week heatmap on each habit — and supports continued development. © A.R.J. Nothing free is taken away if you never upgrade.

Open **Pro** in the menu to see your current plan and the full free-versus-Pro list. **Pro cannot be bought yet:** no Pro checkout is configured, so the Buy Pro button is shown as "not available yet" and no payment is taken in the app. To support A.R.J voluntarily, tap the coffee icon in the side menu on desktop, or in Support below on phones — it opens the official donate page (arj-donate.pages.dev). If someone elsewhere claims to collect payment for HabitForge, treat it as a scam — never send money or crypto to any other address or page claiming to represent HabitForge or A.R.J.

If A.R.J has already issued you a license key (`HF-PRO-XXXX-XXXX-XXXX-XXXX`), activate it on the **Pro** screen. Activation checks the key's format and checksum **on your device only** — no server, account, or network — so it works offline, and it is not copy protection. Your full key is never stored or included in backups; only its last group and a fingerprint stay on the device, and backups never carry the license, so re-enter the key after restoring on a new device. Removing the license, or staying free, never deletes your habits or history.

## 14. Platform notes

The official GitHub Release APK is signed with the A.R.J Android release key and directly installable; CI builds without signing secrets are unsigned. Store distribution needs a signed AAB with the owner's key. Windows builds are unsigned unless a certificate is configured. See README for build commands.

## Bug reports and contributor credit

A person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the contributor's chosen display name and GitHub profile may be listed in `CONTRIBUTORS.md` and linked from the README or guide.

Credit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.

Contributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See `CONTRIBUTING.md` for the reporting and opt-in process.

## Back button and exiting

Back inside the app returns to the previous screen or closes the open dialog immediately; if a form has unsaved changes, Back first asks whether to discard or keep editing. On the main (root) screen, the Android Back button and closing the desktop window ask Stay or Exit before the app closes, with a clear warning when unsaved work would be lost or an export/import operation is still running.
