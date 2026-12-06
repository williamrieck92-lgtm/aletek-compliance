# Aletek Compliance – Fire Safety and HSE

One multi-site web app with two modules, **Fire Safety** (88 tasks) and **HSE** (95 tasks), sharing sites, users and roles, actions, evidence, inspections and the audit log. Built from `docs/FIRE_SAFETY_COMPLIANCE_TOOL_SPEC.md` and `docs/HSE_COMPLIANCE_TOOL_SPEC.md`.

> **Pack v0.2 (Compliance Watch review, 6 Dec 2026).** No task carries a verify flag now. 35 tasks (18 fire, 17 HSE) are flagged **site fact needed** and are driven by per-site answers on the **Site facts** screen (`docs/SITE_FACTS_NEEDED.md`). Out of the box nothing is answered, so 136 task/site combinations sit in **Pending configuration**: amber badge, can't be worked, not counted in compliance %. Only the HSEQ Manager (or a user given `SITE_FACT_ADMIN`) answers a fact, and every answer needs a source.

## Run it on your iPad/iPhone (default build: on device, no login)

Everything runs and is stored on the device. No server, no account, works offline once installed.

1. Put this folder in a GitHub repo and push. In the repo: **Settings → Pages → Source: GitHub Actions**. The workflow in `.github/workflows/pages.yml` runs the tests, builds the app and publishes it to `https://<your-github-name>.github.io/<repo>/`.
2. On the iPad/iPhone open that link in **Safari** → Share → **Add to Home Screen**. Always open the app from that icon (Safari tabs keep separate data).
3. First open: enter your name, Start. Optionally load the two example audits.
4. **Back up weekly:** Backup → Make backup → Save to Files (iCloud Drive) or AirDrop. To move to the other device, restore that file there. A restore replaces that device's data; there is no merge.

Build and check locally (Node 22+):

```bash
npm install
npm run build                 # on-device app into web/dist (with offline service worker)
npm run preview               # serves web/dist on your network: open http://<this-pc-ip>:4173 on the iPad to try it
npm test                      # 52 acceptance tests on node:sqlite
npm run test:sqljs            # the same tests on sql.js, the database engine used on the device
```

**Keep several devices on the same data (optional):** set up a free Supabase project once (`docs/SUPABASE_SETUP.md`), then Backup → Cloud sync on each device.

See `docs/BUILD_NOTES.md` → "On-device, no-login build" for how it works and the risks (backups, one device at a time).

## Server build (optional: multi-user, Entra sign-in, email)

```bash
npm run build:server          # front end that talks to the API
npm run seed -- --demo        # loads seeds, generates 12 months for all 8 sites, imports the two example audits
npm start                     # http://localhost:3001  (API + front end)
```

For front-end work against the API run `VITE_BACKEND=server npm run dev` (API on 3001, Vite on 5173 with a proxy). Dev mode shows a user picker with demo users so you can check what each role sees. Copy `.env.example` to `server/.env` to configure.

## What's in it

| Area | What it does |
|---|---|
| Library | 183 tasks loaded from `docs/seed/*.json`, with flag, site-fact keys, additional intervals and compliance notes. HSEQ-only edits, each edit saves a version snapshot. Verify flags (none in v0.2) still supported; clearing needs a source. |
| Site facts | Catalogue from `docs/seed/site_facts.json` (32 site facts + 10 related settings, 135 site/question pairs). Answer per site with a source; the schedule regenerates straight away. Option answers can carry detail after a colon ("Other (name): J Smith"). "Not yet checked" / "Unknown" count as unanswered. |
| Sites | 8 sites with jurisdiction tags (QLD, NSW, WA, TX_US_FED, US_FED), time zone, compliance-year start, building details and asset flags. |
| Recurrence engine | `due = anchor + n × interval`. Frequencies D, W, M, 2M, Q, 3M, 6M, A, 2Y, 3Y, 5Y, 6Y, 10Y, EVENT. `additional_intervals` (e.g. FS-035 `M +6M,A,5Y`) generate as separate series. `frequency_from_site_setting` picks the cadence from a site fact (HS-057 by electrical environment 3M/6M/5Y; FS-075 diesel weekly or electric monthly, plus annual flow; FS-068 non-supervised every 2 months). Calendar tasks fall due at period end (month, quarter, half, AU 30 Jun / US 31 Dec). Service tasks (AS 1851, NFPA, test-and-tag…) roll from the last completion. Fixed statutory dates (OSHA 300A 1 Feb, ITA 2 Mar, EPCRA 1 Mar, TRI 1 Jul, NPI 30 Sep, NGER 31 Oct). EVENT tasks raised on demand. Idempotent "Generate 12 months" + nightly job. |
| Applicability | Instances only for sites in the task's list, where the asset condition is true (e.g. `has_fdas && fdas_monitored`), and where the site facts say it applies. An unanswered fact gives one **Pending configuration** placeholder per task and site, never a silent N/A. Changing a flag or fact retires untouched future instances and re-plans. |
| Tasks | Pending configuration / Not started / Open / Due soon / In progress / Awaiting evidence / Awaiting approval / Overdue / Done / N/A. Overdue the day after due. Statutory due dates locked unless a reason is given. Statutory tasks escalate to HSEQ after 7 days overdue. |
| Evidence | Drag/drop, file picker and phone camera; 50 MB cap; photo/report/certificate/record; certificates need an expiry; EXIF capture date and SHA-256 stored; locked once the task is Done; replace = new version; never hard-deleted. |
| Inspections | Camera and photo-library buttons on every question (several photos, thumbnails, remove until sign-off; phone photos resized on the device with the capture time kept). Works on iPhone and iPad, and can be added to the home screen. Fire and HSE checklists extracted from the example reports (`docs/seed/*_checklist.json`). Score = Yes ÷ (Yes + No), N/A excluded. "Yes with action" counted separately. A No raises an action. Consistency rule: chemical risk assessment can't be N/A when a register exists. Questions for uninstalled systems pre-fill N/A. Doc numbers `FIRE-<SITE>-<YYYY>-<nnn>` / `HSE-…`. |
| Actions | To do → In progress → Done (needs closure evidence) → Verified (by someone other than the owner). SLA due dates Critical 1 d, High 7, Medium 30, Low 90 (configurable). Repeat findings flagged automatically. |
| Dashboards | Compliance % (done on time ÷ due), overdue, due next 30 days, mean days overdue, evidence completeness, open actions by priority and age, repeat findings, SLA closure, audit scores, drills, site facts needed and tasks pending configuration, traffic lights (95/85), by site and jurisdiction, plus fire and HSE specifics. |
| Year grid | Tasks × 12 months, cells coloured by worst status, filters by site, module, jurisdiction, role and frequency; next 12 months / calendar year / AU financial year. |
| Exports | Excel workbook (Task library, Task instances, Action register, Annual schedule grid, Evidence index). Inspection report in the example's layout: view/print/share on the device, or server-side PDF in the server build. |
| Backup | On-device build: one .zip of the database and every photo, saved through the iOS share sheet; restore on any device. Reminder banner after 7 days. |
| Notifications | Window opens, due soon, overdue, escalation, action due, certificate expiring (60/30 days), new verify flag. Daily digest at 07:00 in each user's site time zone; weekly summary to HSEQ. Sent through Microsoft Graph when configured, otherwise kept in the in-app outbox. |
| Roles | Per-site roles. Production Supervisor sees only ELP; contractors and supporting roles see only their tasks; fire roles see fire tasks at their site; Internal Auditor and Viewer are read-only on controls; library, flags, N/A and approvals are HSEQ-only. |
| Audit log | Every change logged; SQLite triggers reject UPDATE/DELETE on the log. |

## Layout

```
docs/                 the specs, seeds, reference text (+ extracted checklists)
config/               build-authored rules – review these (see BUILD_NOTES.md)
server/src/           business rules + route table (shared by both builds), Express adapter, SQLite drivers (node:sqlite, sql.js)
server/test/          acceptance tests + example audit fixtures
web/src/              React + TypeScript (Vite) front end; web/src/local = on-device runtime (sql.js, IndexedDB, backup)
```

See `docs/BUILD_NOTES.md` for acceptance results, assumptions and what's still to do before go-live.
