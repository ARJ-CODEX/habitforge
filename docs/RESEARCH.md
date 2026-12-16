# HabitForge Research

Research completed before implementation. HabitForge is an installable Android and Windows app; shared web technology is an implementation detail, not the product.

## Behavior science
- Habit formation takes roughly 66 days on average, not 21; consistent tracking and visible feedback predict success more than willpower. HabitForge therefore includes milestones up to 365 and a 66-day milestone.
- A single missed day has no measurable effect on habit formation (Lally et al., 2010), yet binary streaks that reset to zero are a leading cause of abandonment. HabitForge uses configurable grace days, rest/skip days distinct from misses, and a decaying strength score instead of punishment.
- Implementation intentions ("after lunch, I will walk") outperform vague goals; every habit has a cue field shown with reminders.
- Flexible frequency (e.g. 4 times per week, specific weekdays) matches real routines; rest days must not be penalized.

## Market patterns (no product names recorded)
- Offline trackers offer habit-strength scores, heatmaps, and CSV export, but are often single-platform with shallow goals/reminders.
- Polished circle-based trackers support negative habits but cap habit counts, punish streaks, and lack export.
- Gamified/cloud trackers offer skip days but require subscriptions, accounts, and cloud dependence.
- HabitForge position: free core features others charge for (grace days, goals, statistics, export), offline, no account, Android + Windows installable.

## Standards and platform limits
- PWA/installability: manifest with 192/512 and maskable icons (safe zone = central 80% circle), standalone display, service-worker offline shell; install prompt requires HTTPS or a native wrapper.
- Android (Capacitor): keep core/CLI/platform/plugin versions aligned, sync after changes, minimal permissions (notifications only), no cleartext, HTTPS scheme, handle back button and lifecycle cleanup. Release/store builds require signing keys; debug APK is directly installable.
- Windows (Electron): contextIsolation, sandbox, nodeIntegration off, narrow preload bridge, validated IPC, navigation/window-open denial, single instance, CSP. Unsigned builds trigger SmartScreen; signing requires a certificate.
- Accessibility: WCAG 2.2 AA targets — visible focus, keyboard operation, large touch targets, reduced motion, live-region toasts, labelled controls and progress bars.
- Dates: store local calendar-date keys (YYYY-MM-DD) and do civil-date math in UTC to avoid DST/time-zone drift.

## Sources consulted
- Behavior/streak research and market comparisons via web search, December 2026.
- Capacitor and Electron security documentation summaries; MDN PWA manifest/maskable-icon and service-worker guidance; WCAG 2.2.
