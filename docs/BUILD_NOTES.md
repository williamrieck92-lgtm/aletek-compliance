# Build notes – acceptance results, assumptions, open items

Build date 6 Dec 2026. Covers both specs (one app, two modules), phases 0–5 in a first cut. Phase 6 (go-live) is yours.

## Acceptance criteria

Automated tests: `npm test` → 38 passed (`server/test/phase1.test.ts`, `server/test/phase2to5.test.ts`).

| # | Criterion | Result | How it was checked |
|---|---|---|---|
| 1 | 8 sites with tags and asset flags; library loads 87 fire / 93 HSE | Pass | Test AC1 |
| 2 | Generate year: right frequency, anchor, due date; no duplicates on re-run | Pass | Test AC2 (monthly, quarterly, weekly, annual AU vs US, fixed statutory, service roll and re-roll, re-run) |
| 3 | Not in site list or asset flag off → never appears | Pass | Test AC3 across all 8 sites |
| 4 | Overdue the day after due; statutory dates need a reason; escalation after 7 days | Pass | Test AC4 |
| 5 | No Done without minimum evidence; certificate expiry + 60/30-day reminders | Pass | Test AC5 |
| 6 | Fail / No raises action with owner, priority, due; closure needs evidence + independent verifier | Pass | Test AC6 (plus repeat finding) |
| 7 | Scoring reproduces 42/45 and 145/145 | Pass | Test AC7 using the example data as fixtures |
| 8 | Year grid filters; 600+ instances < 2 s | Pass | Test AC8 (server); browser: 5,045 instances rendered in ~0.2 s |
| 9 | Excel and PDF exports | Pass | Test AC9; PDF rendered via Chromium (180 KB for the Bundaberg report) |
| 10 | Graph email for due soon, overdue, escalation; daily digest | Pass with mock | Test AC10 uses a mocked Graph endpoint. Not tested against a real tenant. |
| 11 | Roles enforced; audit log | Pass | Test AC11 + browser check (ELP supervisor sees only ELP) |
| 12 | Verify badge; only HSEQ clears, with source | Pass | Test AC12 |
| 13 | Mobile camera upload; Edge/Chrome/Safari | Partly | Checked in Chromium desktop and iPhone 13 emulation. Not tested on real Safari/Edge or a real phone camera. |

## Things I had to decide (please review)

These live in `config/template_rules.json` and `config/sites_onboarding.json` so they're easy to change. None of them is a legal reference.

1. **Asset gating.** The seed has no asset conditions, so I mapped 36 "where installed" tasks to flags (sprinklers, hydrants, FDAS, lift, forklift, crane…). All sites start with flags off except Bundaberg (FDAS, monitored, hose reels, hydrants – from the FCFC000073 answers) and Mackay (forklift – from the 2026 HSE audit). Until each site's asset survey is done, those tasks won't schedule.
2. **Statutory flag** (locks due dates, drives escalation) is set by pattern: the legal ref mentions an Act, Regulation, OSHA, EPCRA, EP&A, 1904/1910, CFR or the Qld BFSR. That catches some you may not want locked (e.g. toolbox meetings under "WHS Act consultation duty"). Untick in the library where it's wrong.
3. **Service anchor** (roll from last completion) is set where the ref cites AS 1851, NFPA, AS/NZS 3760, AS/NZS 3017, AS 2550, AS 4991, AS/NZS 3788, or the title mentions AFSS. Load each site's last service dates through `PUT /api/baselines` (or I can add a screen) so the first due dates are right; without history they fall due at the end of the current period.
4. **First due date with no history** = end of the current period: month end, quarter end, half-year end, and for annual and multi-year tasks the end of the site's compliance year (AU 30 June, US 31 Dec).
5. **Window open** = one interval before due, capped at 90 days (weekly 6 days, daily same day).
6. **HSEQ approval to close**: FS-001, FS-017, FS-018, HS-084, HS-085. **Certificate with expiry required**: HS-012, HS-052, FS-001, FS-017, FS-086, FS-087.
7. **Example scoring quirks.** To get 42/45 from the Bundaberg data, 9.1, 10.1 and one maintenance-records line must be unscored (the report shows no score against them), and blank 5.3 counts against the score. I assumed the unscored records line is "Evacuation systems" – the report doesn't say which. Duplicate "23.15" became 23.15b. Question 2.3 ("Are there any outstanding actions?") scores Yes as compliant – the wording is backwards and worth fixing.
8. **Mackay 2026 audit**: 18 actions sit on 16 questions all answered Yes – the app now reports these as "Yes with action" (16), which is the score-masking the spec called out.
9. **Imported example actions** are owned by the HSEQ Manager and marked "Recorded as Done in the imported report (not independently verified)".
10. **Daily tasks** (HS-043 machinery pre-starts, HS-050 forklift pre-starts) generate 365 instances per site per year as the spec says. They dominate the task list; you may prefer a daily log with a monthly "pre-starts reviewed" task instead.

## Not done yet / needs your infrastructure

- **Entra ID sign-in**: code is in (MSAL in the browser, JWT validation against your tenant's keys in the API, users matched by object ID or email) but not tested against a real tenant. Needs two app registrations (SPA + API) and the env vars in `.env.example`. Guest contractors work once invited to the tenant and added as users.
- **Graph email**: needs an app registration with Mail.Send, restricted to the sender mailbox by an Application Access Policy. Teams messages not built.
- **Evidence storage**: local disk. Azure Blob / SharePoint adapter and a real virus scan (e.g. Defender for Storage) still to plug into `server/src/evidence.ts`.
- **SharePoint export** of the xlsx/PDF to a "Compliance Records" folder: not built.
- **Database**: SQLite via Node's built-in `node:sqlite` (flagged experimental in Node 22). Fine for a pilot; move to Azure SQL for production.
- **Asset register** table exists but has no screen yet; per-extinguisher servicing is still at task level.
- **Drag-to-move** in the year grid isn't there; due dates move from the task panel (reason required for statutory).
- Hosting (Azure App Service), backups, load test and accessibility audit are Phase 5/6 work.
- Retention: nothing is hard-deleted (evidence withdraw = superseded; audit log append-only). Retention periods themselves still need confirming (verify list).
