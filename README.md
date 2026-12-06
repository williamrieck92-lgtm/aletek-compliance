# Aletek Compliance – Fire Safety and HSE

One multi-site web app with two modules, **Fire Safety** (87 tasks) and **HSE** (93 tasks), sharing sites, users and roles, actions, evidence, inspections and the audit log. Built from `docs/FIRE_SAFETY_COMPLIANCE_TOOL_SPEC.md` and `docs/HSE_COMPLIANCE_TOOL_SPEC.md`.

> **Legal references are unverified.** 119 library tasks (71 fire, 48 HSE) carry an amber ⚠ Verify badge, exactly as in `docs/VERIFY_LIST.md`. Only the HSEQ Manager can clear one, and must record the source. Do not go live until the compliance specialist has cleared or accepted them.

## Run it

Needs Node 22+.

```bash
npm install
npm run build                 # builds the React front end into web/dist
npm run seed -- --demo        # loads seeds, generates 12 months for all 8 sites, imports the two example audits
npm start                     # http://localhost:3001  (API + front end)
npm test                      # 38 acceptance tests
```

For front-end work run `npm run dev` (API on 3001, Vite on 5173 with a proxy).

Dev mode shows a user picker with demo users (HSEQ Manager, site leads, El Paso Production Supervisor, fire contractor, electrician, internal auditor, chief warden, executive viewer) so you can check what each role sees. Copy `.env.example` to `server/.env` to configure.

## What's in it

| Area | What it does |
|---|---|
| Library | 180 tasks loaded from `docs/seed/*.json`. HSEQ-only edits, each edit saves a version snapshot. Verify flags shown amber; clearing needs a source. |
| Sites | 8 sites with jurisdiction tags (QLD, NSW, WA, TX_US_FED, US_FED), time zone, compliance-year start, building details and asset flags. |
| Recurrence engine | `due = anchor + n × interval`. Calendar tasks fall due at period end (month, quarter, half, AU 30 Jun / US 31 Dec). Service tasks (AS 1851, NFPA, test-and-tag…) roll from the last completion. Fixed statutory dates (OSHA 300A 1 Feb, ITA 2 Mar, EPCRA 1 Mar, TRI 1 Jul, NPI 30 Sep, NGER 31 Oct). EVENT tasks raised on demand. Idempotent "Generate 12 months" + nightly job. |
| Applicability | Instances only for sites in the task's list **and** where the asset condition is true (e.g. `has_sprinklers`, `has_fdas && fdas_monitored`). Turning a flag off retires untouched future instances. |
| Tasks | Not started / Open / Due soon / In progress / Awaiting evidence / Awaiting approval / Overdue / Done / N/A. Overdue the day after due. Statutory due dates locked unless a reason is given. Statutory tasks escalate to HSEQ after 7 days overdue. |
| Evidence | Drag/drop, file picker and phone camera; 50 MB cap; photo/report/certificate/record; certificates need an expiry; EXIF capture date and SHA-256 stored; locked once the task is Done; replace = new version; never hard-deleted. |
| Inspections | Fire and HSE checklists extracted from the example reports (`docs/seed/*_checklist.json`). Score = Yes ÷ (Yes + No), N/A excluded. "Yes with action" counted separately. A No raises an action. Consistency rule: chemical risk assessment can't be N/A when a register exists. Questions for uninstalled systems pre-fill N/A. Doc numbers `FIRE-<SITE>-<YYYY>-<nnn>` / `HSE-…`. |
| Actions | To do → In progress → Done (needs closure evidence) → Verified (by someone other than the owner). SLA due dates Critical 1 d, High 7, Medium 30, Low 90 (configurable). Repeat findings flagged automatically. |
| Dashboards | Compliance % (done on time ÷ due), overdue, due next 30 days, mean days overdue, evidence completeness, open actions by priority and age, repeat findings, SLA closure, audit scores, drills, verify count, traffic lights (95/85), by site and jurisdiction, plus fire and HSE specifics. |
| Year grid | Tasks × 12 months, cells coloured by worst status, filters by site, module, jurisdiction, role and frequency; next 12 months / calendar year / AU financial year. |
| Exports | Excel workbook (Task library, Task instances, Action register, Annual schedule grid, Evidence index). Inspection report in the example's layout as HTML or PDF. |
| Notifications | Window opens, due soon, overdue, escalation, action due, certificate expiring (60/30 days), new verify flag. Daily digest at 07:00 in each user's site time zone; weekly summary to HSEQ. Sent through Microsoft Graph when configured, otherwise kept in the in-app outbox. |
| Roles | Per-site roles. Production Supervisor sees only ELP; contractors and supporting roles see only their tasks; fire roles see fire tasks at their site; Internal Auditor and Viewer are read-only on controls; library, flags, N/A and approvals are HSEQ-only. |
| Audit log | Every change logged; SQLite triggers reject UPDATE/DELETE on the log. |

## Layout

```
docs/                 the specs, seeds, reference text (+ extracted checklists)
config/               build-authored rules – review these (see BUILD_NOTES.md)
server/src/           Express API, SQLite (node:sqlite), recurrence engine, services
server/test/          acceptance tests + example audit fixtures
web/src/              React + TypeScript (Vite) front end
```

See `docs/BUILD_NOTES.md` for acceptance results, assumptions and what's still to do before go-live.
