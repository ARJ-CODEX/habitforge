# HabitForge User Guide

HabitForge is an installable Android and Windows app by A.R.J. It works offline, needs no account, and stores data only on your device. This guide is also available inside the app under **Guide**. Project page: https://github.com/ARJ-CODEX/habitforge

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

## 5. Calendar and heatmap

**Calendar** shows gold (done), grey (rest), and red (missed) dots per habit; tap any day to review or correct check-ins. Habit detail shows a 26-week heatmap and full statistics.

## 6. Statistics and goals

**Statistics** shows streaks, strength, last-7/30/90-day rates, totals, and 26-week heatmaps; tap a habit name for its weekday pattern. **Goals** track a streak, total completions, or 30-day rate with an optional deadline, for one habit or for all habits together (best streak, all completions, or average 30-day rate). Milestones: 3, 7, 14, 21, 30, 50, 66, 100, 180, 365.

## 7. Reminders

Enable notifications in **Settings** and set a reminder time per habit. HabitForge reminds once per due, unfinished habit per day. Allow the Android notification permission or Windows notification setting; exact timing depends on the OS and battery policy.

## 8. Categories and archiving

Filter habits by category on the **Habits** screen. Archive habits you stop tracking; history is kept and they can be restored anytime. In **Settings → Start over** you can restore the sample habits or delete all data; both ask first and replace current data, so export a backup beforehand.

## 9. Backup, export, import

In **Settings**, export a JSON backup or CSV of all check-ins. Import validates the file (2 MB limit) and asks before replacing current data. Keep backups before changing devices. Dates are local calendar dates, safe across time zones.

## 10. Data safety

No account, no tracking, no network requirement. Data stays on the device; uninstalling deletes it, so keep backups. Damaged stored data is repaired where possible instead of blocking startup.

## 11. Navigation and accessibility

Chain menu: Today, Habits, Calendar, Stats, Goals, Pro, Guide, Settings. Each screen has one clear primary action, and empty screens explain what to do next. Back/Close buttons, Escape, and Android/browser back all work. Unsaved edits ask before discarding. Reduced motion, keyboard navigation, visible focus, and large touch targets are supported.

## 12. Troubleshooting

- **No reminder:** check due/unfinished status, reminder time, notification permission, and battery restrictions.
- **Streak looks wrong:** check the calendar for rest/grace days and schedule exclusions; weekly habits count weeks.
- **Import failed:** use a HabitForge JSON backup under 2 MB; CSV is export-only.
- **Install blocked:** Android — allow installs from the source once. Windows — verify the source before bypassing SmartScreen.

## 13. Free, Pro, and support

The **free plan is the complete habit tracker**: habits, schedules, streaks with grace and rest days, calendar, 26-week heatmaps, statistics, goals, reminders, and JSON/CSV export are included for everyone, with no account and no ads. **Pro** only adds extras on top — advanced cross-habit insights in Statistics (best weekday overall, average habit strength, most consistent habit) and a 52-week heatmap on each habit — and supports continued development by A.R.J. Nothing free is taken away if you never upgrade.

Open **Pro** in the menu to see your current plan and the full free-versus-Pro list. **Pro cannot be bought yet:** no checkout, sponsor page, or crypto payment details are configured, so the Buy, Sponsor, and Crypto buttons are shown as "not available yet" and no payment is taken in the app. There is no wallet address to send anything to; if someone elsewhere claims to collect payment for HabitForge, treat it as a scam until the details appear in the app and on the project page.

If A.R.J has already issued you a license key (`HF-PRO-XXXX-XXXX-XXXX-XXXX`), activate it on the **Pro** screen. Activation checks the key's format and checksum **on your device only** — no server, account, or network — so it works offline, and it is not copy protection. Your full key is never stored or included in backups; only its last group and a fingerprint stay on the device, and backups never carry the license, so re-enter the key after restoring on a new device. Removing the license, or staying free, never deletes your habits or history.

## 14. Platform notes

Android release builds need the owner's signing key for store distribution; the provided APK is directly installable. Windows builds are unsigned unless a certificate is configured. See README for build commands.
