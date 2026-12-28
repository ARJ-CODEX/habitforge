# HabitForge

HabitForge is an installable habit-tracking app for **Android** and **Windows** (FORGE). © A.R.J.

Project page: https://github.com/ARJ-CODEX/habitforge

Build habits with flexible schedules, forgiving streaks, grace and rest days, calendars, heatmaps, statistics, goals, milestones, and reminders. It works fully offline after installation, needs no account, and keeps all data on your device.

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

## Back button and exiting

Back inside HabitForge works immediately: it closes the open panel, sheet, or view and returns to the previous screen. Back on the main (root) screen does not exit silently; it asks **Stay** or **Exit** first. If unsaved changes or a running operation would be lost, the prompt says so clearly, and unsaved edits ask **Discard** or **Keep editing** instead of being lost silently.

## Install

### Android (APK)
1. Download `HabitForge` APK from the project releases or the Android workflow artifact (`HabitForge-Android-unsigned-test-build`, an unsigned test build, not the signed release APK).
2. Open the APK on your phone. If Android asks, allow installs from your browser or file manager for this one install.
3. Open HabitForge from your home screen and allow notifications if you want reminders.

### Windows (installer or portable)
1. **Installer (recommended):** run `HabitForge-Setup-<version>.exe`, choose the install folder, and finish. HabitForge appears in the Start menu and optionally on the desktop.
2. **Portable:** run `HabitForge-Portable-<version>.exe` directly; nothing is installed.
3. Unsigned builds may trigger a Windows SmartScreen notice. Choose **More info → Run anyway** only if you obtained the file from a source you trust.

The same app can also be installed from a supporting browser via the in-app **Install app** button; the installed result is identical, with its own icon and window. HabitForge is an installed app, not a website service: there is no account, no server, and no network requirement.

## Features

- Habits: yes/no, count with target and unit (8000 steps), duration (20 minutes), and avoid-type habits.
- Schedules: every day, specific weekdays, N times per week, or every N days, each with a start date, cue, category, and optional reminder time.
- Streaks that forgive: configurable grace days, deliberate rest/skip days, and a habit-strength score that decays gently instead of resetting to zero after one miss.
- Calendar with per-day review and correction, 26-week heatmaps, 7/30/90-day completion rates, weekday patterns, current/best streaks, and milestones up to 365 days.
- Goals for streaks, totals, or 30-day completion rate, with optional deadlines.
- Up to four reminders per habit per day, each with its own snooze (max 3 per reminder) and dismiss, remembered across restarts; Android system-scheduled reminders for 14 days; cue chaining (a habit appears under "Next in your chain" on Today as soon as the habit before it is done); categories and filtering; archiving with history kept; starter templates and a daily note.
- Android home-screen widget: up to four habits due today with streaks and one-tap check-in queued on the phone and applied when HabitForge next opens (tap again to cancel the queued check-in); a stale widget asks you to open the app instead of checking in the wrong day.
- Habit links in Statistics, free for everyone: plain-language patterns between habits over the last 90 finished days ("On days you did X, you also did Y 82% of the time…"), only when there are enough comparable days, and always labelled a pattern, not proof of cause.
- Shareable progress card: a PNG image of totals and your longest streak, drawn on the device with a preview before you share or download it; notes are never included and nothing is sent anywhere by the app.
- JSON backup export/import with preview, merge-or-replace, pre-import snapshot, and undo (validated, 20 MB limit, compact format so years of history stay re-importable); CSV export of every check-in and daily note, and CSV import with a preview that counts duplicates inside the file and against your data, lists invalid rows, and lets you choose whether existing check-ins or the CSV win conflicts.
- Dates stored as local calendar dates, so time-zone travel does not shift history.
- First-run welcome that explains the sample habits (keep, remove, or create your own), helpful empty states with a clear next action on every screen, and a habit editor that shows only the fields your choices need.
- Clear chain menu, Back/Close/Escape and Android/browser back support, unsaved-change confirmations, keyboard access, visible focus, large touch targets, and reduced-motion support.
- Complete user guide inside the app and in [GUIDE.md](GUIDE.md).
- Clear **Pro and support** screen: free is the complete app; Pro adds advanced insights and a 52-week heatmap. License-key activation is validated locally only (format + checksum, offline, no account); Pro checkout is an honest placeholder until A.R.J configures it — no payment is taken in the app; voluntary support goes through the coffee icon / official donate page (arj-donate.pages.dev).
- Distinct FORGE icon: a streak flame with a gold check core rising from a calendar whose day cells form a linked gold chain; framing and small-size proof in [docs/icon-framing.png](docs/icon-framing.png).

## Free and Pro

HabitForge free is genuinely complete: habits, schedules, forgiving streaks, calendar, 26-week heatmaps, statistics with plain-language habit links, goals, up to four reminders per habit with cue chaining, the Android home-screen widget, the shareable progress card, and JSON/CSV export plus CSV import, offline with no account. **Pro** adds extras only — advanced cross-habit insights and a 52-week heatmap — and supports development. See the in-app **Pro** screen for the full comparison and your current plan.

**Pro cannot be bought yet.** No Pro checkout is configured, so the Buy Pro button is a disabled placeholder and the app takes no payment. To support A.R.J voluntarily, use the coffee icon in the app or the official donate page (https://arj-donate.pages.dev). Do not send payment or crypto to any other address or page claiming to collect for HabitForge or A.R.J. If A.R.J issues you a license key (`HF-PRO-XXXX-XXXX-XXXX-XXXX`), activate it on the Pro screen: validation is local only (format + checksum, works offline, no server or account, not copy protection), the full key is never stored, and backups never carry the license. Architecture: `FEATURES`/`entitlements()` feature flags and `SUPPORT_CONFIG` (empty until the owner supplies public payment details) in `core.js`.

## Build from source

Shared application code lives at the repository root and is packaged into the installable Android and Windows apps.

```bash
node --test "tests/*.test.mjs"          # automated tests
```

Android (Capacitor):

```bash
cd mobile
npm ci
npm run sync                # stages app code, adds/syncs Android project, applies the offline patch (no INTERNET, widget, version)
npx cap open android        # build/run in Android Studio, or:
cd android && ./gradlew assembleDebug
```

Windows (Electron, secure defaults: sandbox, context isolation, no Node in renderer):

```bash
cd desktop
npm ci
npm run dist                # NSIS installer + portable executable in desktop/dist
```

GitHub Actions workflows build the Android APK (`.github/workflows/android.yml`) and the Windows installer/portable (`.github/workflows/windows.yml`) on demand or on version tags.

## Platform notes and limitations

- CI Android builds are unsigned unless signing secrets are configured in CI; the official GitHub Release APK is signed with the A.R.J Android release key (see Download). Store distribution requires a signed release build (AAB) with the owner's key.
- Windows builds are unsigned unless a code-signing certificate is configured, so SmartScreen may warn on first run.
- Reminder timing depends on OS notification permission and battery policy (Android Doze can defer; force-stop cancels scheduling until reopened; Windows reminders fire while HabitForge runs); an in-app reminder banner with snooze/dismiss is the reliable fallback. Widget check-ins are queued on the phone and applied when HabitForge next opens; the widget shows the snapshot from the last time the app ran.
- Data is local only. Export a JSON backup before changing devices or reinstalling.

## Bug reports and contributor credit

A person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the contributor's chosen display name and GitHub profile may be listed in `CONTRIBUTORS.md` and linked from the README or guide.

Credit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.

Contributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See `CONTRIBUTING.md` for the reporting and opt-in process.

## License

Proprietary. Copyright (c) A.R.J. All rights reserved. See [LICENSE](LICENSE). Project page: https://github.com/ARJ-CODEX/habitforge
