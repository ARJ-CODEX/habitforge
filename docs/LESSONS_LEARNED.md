# HabitForge Lessons Learned

- Forgiveness is a feature: grace days, rest days, and strength decay were designed from research first, not bolted on. A streak model must define today-pending, off-schedule days, and weekly habits explicitly or counts will be wrong in edge cases.
- Civil-date keys beat timestamps for habits. Storing YYYY-MM-DD local dates and doing arithmetic in UTC removes DST and time-zone bugs entirely; tests cover leap years and year boundaries.
- Hostile-data normalization at every boundary (storage load, import, editor save) keeps one code path: `normalizeState`. Caps on habits, check-ins, note length, and import size prevent memory abuse.
- Render user text with textContent/createElement only; the single static innerHTML use is the SVG progress ring with numeric values. CSP `script-src 'self'` backs this up.
- Installable-first packaging: Android APK and Windows installer/portable are the deliverables and the README/guide lead with installation. The shared codebase and offline shell exist to serve those packages.
- Lifecycle: one reminder timer and one rollover timer, both cleared on pagehide; debounced saves flushed on hide; audio context closed. No workers, sockets, or child processes are left running.
- Icon (redesigned): one fused flat-2D mark — a red streak flame with a gold check as its core, rising from a red-header calendar whose day cells form a linked gold chain with today as the checked red link — on glossy black in a gold frame, no white/off-white, transparent outside the frame, maskable artwork inside the 80% safe zone; verified under circle/squircle/rounded masks, with a safe-zone overlay, and at 96/64/48/32 px (docs/icon-framing.png). A single fused silhouette stays readable at launcher size where separate flame/ring/check symbols did not.
- Modal history handling: each modal pushes a history entry so Android/browser back closes the modal instead of leaving the app; unsaved edits intercept close with a confirmation.

- CSP `style-src 'self'` silently blocks inline `style` attributes: progress bars rendered full-width in screenshots despite correct DOM. Setting styles through CSSOM (`el.style.cssText`) keeps CSP strict and works; visual screenshot inspection caught what DOM tests missed.
- Programmatic `history.back()` after closing a modal fires `popstate` that can close the modal underneath; a suppress counter distinguishes self-caused pops from user back navigation.

- Usability audit (first-run/empty states): sample data without an explanation reads as the user's own data, so first run now names the samples and offers keep/remove/create; every empty screen carries its next action; one primary action per screen (a global "New habit" button competed with "New goal"); editors use progressive disclosure (only fields the chosen type/schedule need, optional settings under a labelled "More options") instead of showing all 13 fields; confirmation buttons name the action ("Delete habit", "Keep editing") instead of Cancel/Confirm; a control hidden by a mobile media query (Install app) must have a reachable home on phones (Settings); "All habits" goal metrics must be defined for every metric or they silently stay at zero.

- Pro path without fake monetization: free keeps every shipped feature; Pro gates only new extras (advanced insights, 52-week heatmap) through a `FEATURES` registry + `entitlements(state)` so gating is one testable place, not scattered `if (pro)` checks. License validation is local format+checksum and is labelled as such (offline, no server, not copy protection) instead of implying server verification. Store only key last-group + fingerprint, strip the license from backups/imports so it cannot be shared by file, but preserve the device's own license across import/restore/delete-all so data operations never silently downgrade the user. Checkout/sponsor/crypto live in one empty `SUPPORT_CONFIG`; the UI renders disabled "not available yet" placeholders from it, so adding real public payment details later is a config change, and until then nothing can look buyable or publish an invented wallet address. An 8th bottom-nav item needs smaller mobile nav type/dots and an overflow check at 390px.
- Re-review pattern: filter-then-cap at every collection boundary, claim reminder state before dispatch, adopt cross-tab saves via the storage event, and never overwrite a corrupt original whose recovery copy failed to store; verify overflow at 280px and 200% font, not only 390px.

## Contributor credit policy

- Verified bug reporters may opt in to public credit by chosen display name and GitHub profile.
- Never publish contributor credit without both verification and explicit consent; anonymous and pseudonymous reporting must remain available.
- Keep private data, secrets, and sensitive security details out of public reports and contributor entries.
- Credit is recognition only and does not change A.R.J ownership, copyright, licensing, payment, or decision authority.

## Back law (2026-12-17)

- Root-exit prompt was missing: Android Back / desktop close exited silently. The shipped Android shell is the manual WebView shell in `native-build/build-android-shells.py`, not Capacitor, so Capacitor `backButton` listeners never fire in the APK; the shell now delegates Back to `window.__arjBack()` and the web layer asks Stay/Exit at root, with stronger wording for unsaved data or running operations. Desktop close asks through `window.__arjRequestExit()`.
- Lesson: verify which native shell actually ships before trusting framework back handlers; test root Back, dirty-form Back, and window close on a real device/desktop before release.

## Permanent-test audit 2026-12-17 (group A, Android early)

- Evidence grading is mandatory: mock/unit = E1, real Chromium/dex/APK
  tools = E2, packaged artifact = E3, real phone/hardware = E4. This audit
  reached E2 (real Chromium overflow/CSP/focus/Back checks, real
  aapt2/dexdump on the staged APK); real-phone install/launch/Back/icon
  framing is still E4-untested and must be stated upfront.
- Added `tests/permanent-tests.test.mjs` (10 tests): strict CSP with no
  `unsafe-inline`, no inline style attributes or injected `<style>`
  (dynamic widths via CSSOM only — the GameBoostForge 100%-bar trap),
  root Back Stay/Exit + Escape + single-dialog guard + focus restore,
  maskable icon opaque full-bleed verified from real PNG pixels,
  overflow guards, timer cleanup (no `unref`), service-worker precache
  completeness, corrupt-data/busy guards, hostile core inputs.
- Android shell: added adaptive-icon layers (foreground artwork fitted
  inside the 66/108 safe circle), round icons for every density, and
  `android:roundIcon`; removed the unused INTERNET permission (the app
  makes no network requests; external links open in the browser).
  Dex completeness re-verified: 7 classes including anonymous `$1`-`$4`
  and `ArjBridge` (the HabitForge crash lesson).
- Fixed: CSP had no `object-src`; added `object-src 'none'`. Note the any-purpose icon artwork fills ~97% of its frame, so launcher masks would crop it — the new adaptive foreground/round icons fit the artwork inside the safe circle instead. SW cache bumped.

## Desktop overflow audit Group 7 (2026-12-17)
- Electron/Xvfb at 800x600, 1024x768, 1280x800, default + 22px root font, all main views/modals: nav emoji (.8rem) exceeded the 24px .nav-dot circle at 22px root, and bottom-nav labels were 9.92px at <=820px. Fixed in style.css (glyph capped at 13px, nav labels 12px); SW cache habitforge-v7. Re-test 78/78 checks pass, suite 51/51. Real Windows desktop untested.
