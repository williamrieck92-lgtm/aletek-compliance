# Build notes – acceptance results, assumptions, open items

Build date 6 Dec 2026. Covers both specs (one app, two modules), phases 0–5 in a first cut. Phase 6 (go-live) is yours.
Updated the same day to **pack v0.2** (Compliance Watch review): 88 fire + 95 HSE tasks, site facts instead of verify flags, extra intervals, new frequency codes. What changed in the build is at the end.

## Acceptance criteria

Automated tests: `npm test` → 51 passed (`server/test/phase1.test.ts`, `server/test/phase2to5.test.ts`, `server/test/v02_sitefacts.test.ts`, `server/test/photos.test.ts`).

| # | Criterion | Result | How it was checked |
|---|---|---|---|
| 1 | Sites with tags and asset flags; library loads 87 fire / 95 HSE and the site-fact catalogue | Pass | Tests AC1 and "v0.2 seed" |
| 2 | Generate year: right frequency, anchor, due date; no duplicates on re-run | Pass | Test AC2 (monthly, quarterly, weekly, annual AU vs US, fixed statutory, service roll and re-roll, re-run) plus v0.2 tests for additional intervals (FS-035, FS-036, HS-058), site-setting frequencies (HS-057, FS-075, FS-068) and 2M/2Y/10Y |
| 3 | Not in site list or asset flag off → never appears | Pass | Test AC3 across all sites; site-fact "off" answers tested in v0.2 tests |
| 4 | Overdue the day after due; statutory dates need a reason; escalation after 7 days | Pass | Test AC4 |
| 5 | No Done without minimum evidence; certificate expiry + 60/30-day reminders | Pass | Test AC5 |
| 6 | Fail / No raises action with owner, priority, due; closure needs evidence + independent verifier | Pass | Test AC6 (plus repeat finding) |
| 7 | Scoring reproduces 42/45 and 145/145 | Pass | Test AC7 using the example data as fixtures |
| 8 | Year grid filters; 600+ instances < 2 s | Pass | Test AC8 (server); browser: 4,930 instances rendered in ~0.25 s |
| 9 | Excel and PDF exports | Pass | Test AC9; PDF rendered via Chromium (180 KB for the Bundaberg report) |
| 10 | Graph email for due soon, overdue, escalation; daily digest | Pass with mock | Test AC10 uses a mocked Graph endpoint. Not tested against a real tenant. |
| 11 | Roles enforced; audit log | Pass | Test AC11 + browser check (ELP supervisor sees only ELP) |
| 12 | Site-fact-needed tasks show an amber badge, are driven by SiteSetting values, and don't count in compliance % until answered; only HSEQ or a nominated admin sets a fact, with the source | Pass | Tests "AC12 site facts drive tasks" (incl. HTTP) + browser: answer BDG occupier on the Site facts screen, FS-001 moves from Pending configuration to Planned |
| 13 | Mobile camera upload; Edge/Chrome/Safari | Partly | Inspection photo flow (camera, library multi-select, thumbnails, remove, upload progress) run in Chromium emulating iPhone 13, iPhone SE, iPad (7th gen) and iPad Pro 11 landscape: no sideways scroll, no field that triggers iOS zoom, no console errors. Not yet tested in real Safari on a real iPhone/iPad (no WebKit in the build container) – do the device check in the list below. |

## Things I had to decide (please review)

These live in `config/template_rules.json` and `config/sites_onboarding.json` so they're easy to change. None of them is a legal reference.

1. **Asset gating.** The seed has no asset conditions, so I mapped 36 "where installed" tasks to flags (sprinklers, hydrants, FDAS, lift, forklift, crane…). All sites start with flags off except Bundaberg (FDAS, monitored, hose reels – from the FCFC000073 answers; hydrants are now a site fact, see v0.2 item 7) and Mackay (forklift – from the 2026 HSE audit). Until each site's asset survey is done, those tasks won't schedule.
2. **Statutory flag** (locks due dates, drives escalation) is set by pattern: the legal ref mentions an Act, Regulation, OSHA, EPCRA, EP&A, 1904/1910, CFR or the Qld BFSR. That catches some you may not want locked (e.g. toolbox meetings under "WHS Act consultation duty"). Untick in the library where it's wrong.
3. **Service anchor** (roll from last completion) is set where the ref cites AS 1851, NFPA, AS/NZS 3760, AS/NZS 3017, AS 2550, AS 4991, AS/NZS 3788, or the title mentions AFSS. Load each site's last service dates through `PUT /api/baselines` (or I can add a screen) so the first due dates are right; without history they fall due at the end of the current period.
4. **First due date with no history** = end of the current period: month end, quarter end, half-year end, and for annual and multi-year tasks the end of the site's compliance year (AU 30 June, US 31 Dec).
5. **Window open** = one interval before due, capped at 90 days (weekly 6 days, daily same day).
6. **HSEQ approval to close**: FS-001, FS-017, FS-018, HS-084, HS-085. **Certificate with expiry required**: HS-012, HS-052, FS-001, FS-017, FS-086.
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

## Pack v0.2 update (6 Dec 2026)

**What changed in the app**

- `docs/` now holds the v0.2 pack (specs, seeds, `SITE_FACTS_NEEDED.md`, `VERIFY_RESULTS.md`, `seed/site_facts.json`). The two extracted checklists and these notes are kept.
- **Site facts (SiteSetting).** New tables `site_fact_def` (catalogue) and `site_setting` (one answer per site and key, with source, who and when). Screen: *Site facts*. API: `GET /api/site-facts`, `PUT /api/site-facts/:site/:key {value, source}`, which regenerates the site's schedule straight away. Every answer is in the audit log.
- **Who can answer:** HSEQ Manager, or a user given the new `SITE_FACT_ADMIN` role at that site (or `*`). That's the "nominated admin" in the spec.
- **Pending configuration.** While any fact a task depends on is unanswered at a site, the task gets one placeholder instance at its first due date: amber badge listing the missing keys, can't be started or completed, never goes Overdue, and is left out of compliance %, overdue counts and due-next-30. HSEQ can still mark it N/A. When the fact is answered, the placeholder is superseded and the real series is generated.
- **Frequencies** 2M, 3M, 2Y and 10Y added. **additional_intervals** generate as separate series (own period labels, own service roll), so FS-035 runs monthly, 6-monthly, yearly and 5-yearly at once.
- **frequency_from_site_setting** reads the answer and a frequency map. Change the answer and untouched instances of the old cadence are retired and the new cadence is planned.
- Dashboard: "Site facts needed" (unanswered site/question pairs) and "tasks pending configuration" replace the verify count. The verify count card only shows if a verify flag is raised again.
- Library shows the flag, site-fact keys, extra intervals and the pack's compliance notes. Excel library sheet has the new columns; instance sheet shows the series frequency and missing facts.
- Fixed while testing: `npm run seed -- --demo` didn't pass `--demo` through to the server workspace, so the example audits weren't loaded. An empty `TODAY` env var no longer breaks dates.

**Decisions to review** (all in `config/site_fact_rules.json`, build-authored, not legal sources)

1. **Answers that switch a task off** (`off_when`), e.g. FS-016 when there are no sole-occupancy units, HS-029 when NGER thresholds are not met, HS-085 when ELP peak employment is under 20, FS-068 when the alarm is supervised. I only did this where the answer plainly removes the duty. Everything else stays on once answered, and HSEQ marks it N/A if needed (FS-007 Fire Safety Adviser is an example: the app doesn't work out "high occupancy" from class and headcount).
2. **Frequency maps.** HS-057: Construction / demolition → 3M, Factory / workshop / manufacture → 6M, Office / low-risk → 5Y (the pack's "typical" values). FS-075: diesel → weekly + annual flow, electric → monthly + annual flow, no pump → no task. FS-068: not supervised → every 2 months; supervised → no task from this row, follow the NFPA 72 schedule in FS-069/FS-070. An answer with no mapping keeps the task pending rather than guessing.
3. **Options** for the 10 related settings (the catalogue has none): Yes/No, plus the three above. `fire_pump_driver` (the key on FS-075) is read from `has_fire_pump_elp`, which asks the same question.
4. **"Not yet checked" and "Unknown"** count as unanswered, so those tasks stay pending.
5. **FS-014** (s 146N unwanted alarms) now falls due 30 Sep each year as a placeholder for "after the gazette is published". Change it to the real gazette date once known.
6. **Asset flags vs site facts.** Where the pack now has a site fact or related setting (sprinklers, hydrants, pumps, EWIS, standby generator, emergency lift, asbestos, accommodation units, standpipes, private hydrants, fixed systems, pressure equipment), the old asset flag is gone and the fact drives it. Plain equipment flags (FDAS, hose reels, doors, dampers, forklifts, cranes, AED…) stay on the Sites screen.
7. **Bundaberg hydrants.** The FCFC000073 audit answered hydrants Yes, but I haven't pre-filled `has_hydrants_au`: the spec says only HSEQ sets facts, with a source. FS-036 at BDG is pending until you answer it (cite the audit).
8. **Company-level facts** (`nger_thresholds_met`, `osha_300a_certifier`) are answered per site as the catalogue lists them. If you'd rather answer once for the company, that's a small change.

**Out of the box:** 135 unanswered site/question pairs and 136 pending task placeholders across the original 8 sites (134 and 135 after the browser test answers the BDG occupier). Work through the Site facts screen site by site; the schedule fills in as you go.

## iPhone / iPad and inspection photos (6 Dec 2026)

**What's in**

- **Photos on every inspection question.** Two buttons: *Camera* opens the camera straight away; *Library* opens Photos/Files (and the camera) and takes several at once. Thumbnails show under the question; tap to open full size, × to remove. Upload progress shows ("Uploading 2 of 3…"); a failed upload says so and keeps your answers.
- A **No** answer without a photo gets an amber prompt "Add a photo of what was found". It nudges, it doesn't block, so you can still close out a question when a photo isn't possible.
- Photos sit with the question in the PDF/HTML report. They can be removed until the inspection is signed off, then they're locked (same rule as task evidence). Removal is a soft delete and stays in the audit log.
- **Photo size.** iPhone shots (3–6 MB, HEIC from the library) are resized on the device to max 2560 px JPEG before upload, so they upload quickly on site mobile data and open in every browser and in the PDF. The EXIF capture time is read first and stored as `captured_on`, so resizing doesn't lose when the photo was taken. If a device can't decode a file, the original is sent.
- The same resize applies to task evidence photos.
- **iPhone layout.** Fixed a real bug: the header was wider than the screen, so the page scrolled sideways and the "Start inspection" card covered the history list. The header now stacks on phones, the menu scrolls sideways in one line, and it no longer sticks to the top and takes half the screen.
- **Touch.** On touch screens buttons and fields are 44 px high (Apple's minimum) and field text is 16 px, so Safari doesn't zoom in when you tap a field. Safe areas are respected for the notch and home bar.
- **Home screen.** Safari → Share → *Add to Home Screen* gives a "Compliance" icon that opens full screen like an app (icons, manifest and Apple meta tags added).

**Check on real devices before go-live** (I could only emulate; the build container has no WebKit):

1. iPhone and iPad, current iOS Safari: sign in with Entra (redirect flow, no pop-up), open an inspection, take a photo with *Camera*, add two from *Library*, confirm the thumbnails and that the PDF shows them.
2. Settings → Safari → Camera = Ask/Allow; the first camera use asks permission.
3. Pick a HEIC photo from the library and confirm it arrives as JPEG.
4. Add to Home Screen and run the same flow from the icon.

**Not done**

- **Offline.** No signal = no upload. Answers and photos are saved per tap, so you lose nothing already sent, but you can't work in a plant room with no coverage and sync later. That needs a service worker plus a local queue (IndexedDB); worth it if your sites have dead spots. Tell me and I'll scope it.
- Photo annotation (circle the defect) isn't built.

## On-device, no-login build for iPad/iPhone (6 Dec 2026)

You asked for a tool that runs on its own, needs no login, is yours only, and runs mainly on iPad/iPhone, free and with no live sync. That is now the default build.

**How it works**

- The whole app runs in Safari on the device. The database is SQLite compiled to WebAssembly (sql.js); it saves to the device's storage (IndexedDB) a moment after every change and when you leave the app. Photos and certificates are stored on the device too.
- The business rules are the same code as the server build: one route table (`server/src/routes.ts`) serves both. The full acceptance suite runs on both database drivers (`npm test` and `npm run test:sqljs`, 52/52 each).
- **First run:** enter your name, optionally load the two example audits. It loads the task library and 5 sites and builds 12 months of tasks (under a second in testing). You hold every role, so nothing is blocked.
- **Each day you open it:** it rolls the 12-month schedule forward and raises due/overdue reminders (in-app; no email from the device).
- **Offline:** a service worker keeps the app files on the device. After the first open with signal, it opens and works with none, photos included.
- **Reports:** *View / print report* opens the report in the app (photos embedded). *Print / PDF* → iOS print sheet → pinch out or Save to Files gives a PDF. *Share report file* sends the standalone HTML.
- **Backup / restore** (new *Backup* menu): one .zip with the database and every photo. On iPhone/iPad it opens the share sheet (Save to Files/iCloud Drive, AirDrop, Mail). Restore replaces everything on the device after a confirmation. An amber banner shows until you've made a backup in the last 7 days.
- **Single-user rule change:** actions normally need verifying by someone other than the owner. In this build you verify your own, and the audit log records each one as `self_verified: single-user mode`. Raise this with your certification body if you rely on the tool for ISO 45001 evidence of independent verification.
- Hidden in this build: users/roles admin, email outbox, dev sign-in. The server build (Entra sign-in, multi-user, email digests, server PDF) is still there: `npm run build:server` then `npm start`.

**Risks you're accepting with this choice**

- **Records exist only on the device until you back up.** Lose or wipe the iPad without a recent backup and the records are gone. iOS can also clear website storage for apps not added to the Home Screen, or if the device runs very low on space. Mitigation: install to the Home Screen, back up weekly to iCloud Drive. The app asks iOS to keep its storage; the Backup page shows whether iOS agreed.
- **No merge between devices.** A restore replaces. Work on one device at a time and move the backup each time you switch. If you edit on both, the last restore wins and the other device's changes are lost.
- **Safari tab ≠ Home Screen app.** They keep separate data. Always open from the icon.
- **Keep the same web address.** Data belongs to the address it was created at. If the address changes, back up first and restore at the new one.
- **Public hosting.** On a free GitHub account, GitHub Pages sites are public. Anyone with the link can load the app shell and the seed data in it (task library, site names, legal references). Your records and photos never leave your device. If the seed data is commercially sensitive, use a private repo with a paid GitHub plan, or another free static host fed from a private repo.

**Check on your real devices** (emulated iPhone 13 and iPad 7th gen only; no WebKit in the build container):

1. Open the link in Safari → Share → Add to Home Screen → open from the icon → set up.
2. Run an inspection with camera and library photos; view the report; Print → Save to Files as PDF.
3. Airplane mode, close the app fully, reopen from the icon: it should open with your data.
4. Backup → Save to Files. On the second device: install, open, *Restore from a backup file*, pick it from Files.

## Aletek branding (6 Dec 2026)

Matched to www.aletek.com.au: charcoal `#1a1819` header with the reversed "ALETEK | Built to Protect" logo, red `#e30414` buttons and accents (hover `#cf0412`), light `#f9f9f9` background, grey `#5c5c5c` secondary text, Montserrat (bundled in the app so it works offline). Home-screen icon is the Aletek mark on charcoal. Inspection reports carry the logo band and charcoal/red section headers; the Excel export has charcoal header rows. Logo and icon files were taken from the website (`web/public/aletek-logo.png`, icons); swap in master artwork from marketing if you have it. Status colours (overdue red, due-soon amber, done green) are unchanged so status reads the same as before.

## Site facts hidden (6 Dec 2026)

At your request the Site facts screen, its menu item, the amber "Site fact needed" badges, the Library filter and the dashboard link are hidden (`SHOW_SITE_FACTS = false` in `web/src/ui.tsx`). The engine is unchanged: the 35 fact-driven tasks still show as **Pending configuration** (136 task/site combinations), stay out of the compliance %, and the dashboard shows the count. Clear them by marking N/A per site with a reason, or set the flag back to `true` to answer the facts and let them schedule.

## Cloud sync with Supabase (6 Dec 2026)

Optional, off until you connect a device (Backup → Cloud sync). Set-up steps: `docs/SUPABASE_SETUP.md`; database and storage rules: `docs/supabase-setup.sql`.

**How it works.** Still local-first: each device keeps its full copy and works offline. Sync copies the whole database (gzipped, ~0.3 MB) and each photo to a private Supabase Storage bucket, and keeps the current version number in one Postgres row per user. A device pushes only if the cloud is still on the version it last saw (compare-and-set on that row), so two devices can't overwrite each other silently. When both changed, the app asks which copy to keep; the other stays as a recovery point (last 10 versions, Backup → Cloud sync → Recovery points). The daily schedule roll doesn't count as an edit, so it never triggers the prompt. A device that already has records is never overwritten on connect without asking. Photos download to other devices after a sync, so they're available offline.

**Security.** Row-level security limits every row and file to the signed-in user. Turn public sign-ups off and create your one user in the dashboard. The anon key and project URL are typed into each device, not stored in the (public) repo. Pick the Sydney region so records stay in Australia.

**Tested** against a stand-in for the Supabase endpoints (sign-in, refresh, PostgREST, Storage) with two emulated devices: connect, push with photo, new device loads data and photos, edits both ways, offline edit → conflict prompt on reconnect, keep-device and use-cloud paths (use-cloud saves a backup file first), recovery points, backup restore with sync on, wrong password. **Not yet run against a real Supabase project** – do the first connect on your main device and check the cloud version appears (Table Editor → sync_state) before relying on it.

**Limits.** No merge: if you edit on two devices before either syncs, you choose one copy and the other device's edits since its last sync are dropped (they're still in the safety backup or a recovery point). Free tier: 1 GB files (~1,500–2,500 photos), project pauses after 7 days idle (restore it in the dashboard; devices keep working meanwhile).

## US offices removed (Dec 2026)

The app covers El Paso and the four Australian sites only. The former US office sites, FS-087 (office landlord certificates), the `landlord_fire_certificate` site fact, the office-only asset flag and the California/Colorado wording in FS-065, HS-012 and the site-fact notes are gone from the seed and docs. Devices that had them are cleaned by the one-off update in `server/src/data-updates.ts` (`2026-12-us-office-references-removed`); a site with recorded work is kept hidden so the record isn't lost. Library is now 87 fire + 95 HSE tasks.

## Clean up test data (Dec 2026)

- **Delete inspection** (HSEQ only, on the inspection page): removes the inspection, its answers, the actions raised from it and their photos. Logged in the audit log.
- **Admin → Clean up → Clear task list** (HSEQ only, type CLEAR): deletes every task, its files and reminders, then rebuilds 12 months from today. Keeps sites, library, site details, last-service baselines, inspections and actions (task links on those are cleared).
- Code: `server/src/cleanup.ts`, routes `DELETE /api/inspections/:id` and `POST /api/tasks/clear`, tests in `server/test/cleanup.test.ts`.

## Internal audits (IMS, Dec 2026)

New **Internal audits** screen built on ALK-FRM-116 V3 (IMS Internal Audit Checklist and Report, draft WP-08-D04), used with ALK-STD-017.

- Parts A–H as tabs: plan and team, conflict-of-interest declarations, opening meeting, checklist (D1 ISO 9001:2026, D2 ISO 14001:2026, D3 ISO 45001:2018, D4 legal and other requirements, D5 previous findings), findings register, report and distribution, closing meeting and sign-off, follow-up and close-out.
- Checklist rows come from `docs/seed/ims_audit_checklist.json` (61 rows, criteria summarised as in the form). Rows are scoped by the standards picked and, for jurisdiction rows, by site country (AU rows for Australian sites, USA rows for El Paso). The form's California row (D4.9) and the Cal/OSHA wording are left out; D4 is renumbered.
- Rating a row OFI, Minor NC or Major NC opens a finding (F1, F2…) with the form's default severity. Corrective actions are not kept here: the NCR (ALK-FRM-052) and CAR (ALK-FRM-128) numbers are recorded, with the next-step dates from the rating table (working days, Mon–Fri; public holidays not known).
- Status: Planned → In progress → Reported → Closed. Issuing the report needs every in-scope row rated (or "Not audited"), evidence for rated rows, a statement for every finding and a conclusion. Closing needs NCR numbers for every NC, CAR numbers for High severity and a follow-up result. After the report is issued the checklist and finding text are fixed; NCR/CAR numbers, dates and follow-up still change. HSEQ can reopen or delete.
- HSEQ Manager and internal auditors run audits; whole-company viewers can read them. Branded printable report in the FRM-116 layout (A4 landscape). Names and dates stand in for signatures.
- Code: `server/src/ims-audit.ts`, tables `ims_audit`, `ims_audit_item`, `ims_audit_finding`, screen `web/src/pages/Audits.tsx`, tests `server/test/ims_audit.test.ts`.
