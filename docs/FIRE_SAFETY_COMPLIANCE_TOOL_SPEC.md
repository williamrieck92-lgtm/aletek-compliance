# Annual Fire Safety Compliance Tool – Build Specification

*Prepared for Aletek (William Rieck, Global HSEQ Manager) to hand to Claude Code. Draft v0.1, 6 Dec 2026. Legal references are not yet verified by a compliance specialist; items marked ⚠ **verify** must be confirmed. Aletek makes thermal blankets, exhausts, DPFs and sound suppression for mining. Document-system context: AIMS (numbers like ALK-SOP-046, ELP-USA-ALK-SOP-045) – link tasks to AIMS document numbers via an optional `aims_doc_ref` field on TaskTemplate.*

Reference example for this spec: `reference/EXAMPLE_FIRE_AUDIT_Bundaberg_text.txt`.

## 1. Purpose and users

**Purpose.** A multi-site web application that turns Aletek's annual fire safety compliance obligations into a scheduled, evidenced, auditable programme: every obligation is generated as dated tasks per site, assigned to a role, closed with evidence, and rolled up into dashboards and exportable reports. It also runs the point-in-time inspection/audit checklist shown in the example report (Bundaberg 'Building Fire Safety Compliance Audit' (doc no. FCFC000073, 5 Jun 2026, score 42/45 = 93.33%, 4 actions)) and feeds findings into one action register.

**Users and roles**

| Role code | Who | Can do |
|---|---|---|
| HSEQ_MANAGER | William Rieck (Global HSEQ Manager) | Everything; global dashboard; approve closures; sign off annual statements; manage library |
| SITE_LEAD | Site leads (Bundaberg, Mackay, Rutherford, Perth, office leads) | Own site tasks, upload evidence, raise actions |
| PROD_SUPERVISOR | Production Supervisor, El Paso (ELP site responsibility) | ELP site tasks, drills, permits, training evidence |
| FIRE_SAFETY_ADVISER / CHIEF_WARDEN / FIRE_WARDEN | Site fire roles | Fire tasks, drills, monthly checks |
| FIRE_CONTRACTOR / ELECTRICIAN / LIFT_CONTRACTOR / COMPETENT_PERSON | External or competent persons | Upload service reports against tasks (may be invited as guests, limited to their tasks) |
| INTERNAL_AUDITOR | Independent auditor | Run audits; read-only on documents/tasks they audit (ISO 19011 independence – must not author the controls they audit) |
| DOC_CONTROLLER / COMPLIANCE_WATCH / FIRST_AID_OFFICER / FACILITIES / FINANCE / OPERATOR | Supporting roles | Assigned tasks only |
| VIEWER | Executives, regulators on request | Read-only |

Roles are assigned per site (a user can be SITE_LEAD at MKY and VIEWER elsewhere). Production Supervisor is the ELP site-responsibility role.

## 2. Multi-site setup and jurisdiction tags

Each site has a `jurisdiction` tag that selects which legal references apply. Tags: **QLD**, **NSW**, **WA**, **TX_US_FED** (Texas, federal OSHA). Denver, Los Angeles and San Francisco are tagged **US_FED** with a state note: California is a state-plan (Cal/OSHA) state, so California office obligations must be verified before go-live; Colorado and Texas are federal-OSHA states for private employers (verify).

| Site ID | Site | Country | Jurisdiction tag | Type |
|---|---|---|---|---|
| BDG | Bundaberg (Head Office) | AU | QLD | Office + 2 commercial/industrial buildings |
| MKY | Mackay | AU | QLD | Branch / operations (John Vella Drive) |
| RUT | Rutherford | AU | NSW | Operations |
| PER | Perth | AU | WA | Operations |
| ELP | El Paso | US | TX_US_FED | Only US manufacturing site |
| DEN | Denver | US | US_FED | Office (state CO – verify) |
| LAX | Los Angeles | US | US_FED | Office (state CA – verify Cal/OSHA) |
| SFO | San Francisco | US | US_FED | Office (state CA – verify Cal/OSHA) |

Rules: (1) A library task has a `sites` list; instances are generated only for sites in that list **and** where the site's `asset_flags` allow it (e.g. `has_sprinklers`, `has_hydrants`, `has_fire_pump`, `has_generator`, `has_lift`, `has_stairwell_pressurisation`, `has_ewis`). Tasks marked "where installed" must be gated by an asset flag. (2) Site addresses and building classes are TBC and must be captured on onboarding (building class, floor area, accommodation units Y/N, FDAS monitored Y/N). (3) Every task shows its jurisdiction badge and reference text.

## 3. Data model

Use these entities (relational; SQL Server/Azure SQL or SQLite for the first phase).

- **Site**(id, name, country, jurisdiction, type, address, building_class, floor_area_m2, asset_flags JSON, active)
- **User**(id, name, email, entra_object_id) and **SiteRole**(user_id, site_id, role_code)
- **TaskTemplate** (the library): id (`FS-001`), category, title, frequency_code, interval (months or days), legal_ref, role_code, evidence_required (text + min_files), sites[], asset_condition, verify_flag, verify_note, active, version, last_reviewed_on, reviewed_by
- **TaskInstance**: id, template_id, site_id, period_label (e.g. 2026-Q3), due_date, window_open_date, assigned_to, status (Not started / In progress / Awaiting evidence / Done / Overdue / Not applicable), completed_on, completed_by, result (Pass/Fail/N-A), notes, approved_by, approved_on
- **Evidence**(id, task_instance_id, file_url, file_name, type [photo, report, certificate, record], uploaded_by, uploaded_on, expires_on, serial_or_asset_ref)
- **Asset**(id, site_id, type [extinguisher, hose reel, FDAS panel, hydrant, emergency light, crane, forklift…], serial, location, install_date, next_test_due, status) – needed for per-extinguisher and per-device servicing
- **Inspection**(id, site_id, template [fire_audit | hse_audit], doc_no, conducted_on, prepared_by, personnel, score_yes, score_total, score_pct, signed_off_by, signed_off_on)
- **InspectionSection** / **InspectionQuestion**(code, text, answer [Yes/No/N-A], photos[], comment, flagged)
- **Action**(id, source [task|inspection|incident], source_ref, title, description, priority [Low/Medium/High/Critical], status [To do/In progress/Done/Verified], assignee, due_date, created_by, root_cause, closure_evidence, verified_by, repeat_of_action_id)
- **Notification**(id, user_id, kind, task_instance_id, sent_on, channel)
- **AuditLog**(id, user_id, entity, entity_id, change, timestamp) – append-only
- **Frequency** lookup (codes below)

**Frequency codes**

| Code | Label | Recurrence rule |
|---|---|---|
| D | Daily | {"days": 1} |
| W | Weekly | {"days": 7} |
| M | Monthly | {"months": 1} |
| Q | Quarterly | {"months": 3} |
| 6M | 6-monthly | {"months": 6} |
| A | Annual | {"months": 12} |
| 3Y | 3-yearly | {"months": 36} |
| 5Y | 5-yearly | {"months": 60} |
| 6Y | 6-yearly | {"months": 72} |
| EVENT | Event-driven | no schedule – created on event |

**Inspection checklist sections** (seed from the example report; the full question text is in `reference/` – extract it into `seed/fire_checklist.json`):

- 1 Building details
- 2 Previous audit
- 3 Evacuation routes
- 4 Exit doors
- 5 Fire/smoke doors and walls
- 6 Evacuation signs/diagrams – general
- 7 Evacuation signs – accommodation units
- 8 Occupancy limits – obligations
- 9 Exit signs/emergency lighting
- 10 Fire extinguishers / 10.2 fire blankets
- 11 Fire hose reels
- 12 Fire detection and alarm systems
- 13 Evacuation system
- 14 Sprinkler system
- 15 On-site hydrant system
- 16 Hydrant/sprinkler pumpsets
- 17 Stairwell pressurisation
- 18 Smoke and heat ventilation
- 19 Standby power supply
- 20 Emergency lift – fire service control
- Maintenance records available (per system)
- 21 Critical defects
- 22 Miscellaneous (housekeeping)
- 23 Evacuation planning, instruction & practice (16 questions)
- 24 Approval documents
- 25 Occupier's statement (annual)
- 26 Record security
- Sign off

**Scoring rule (from the example):** score = Yes ÷ (Yes + No); N/A excluded; a section with 0 answered shows N/A not 0%. Show percentage per section and overall. Flagged items = questions answered with a failing answer. **Improvement over example:** any question answered "Yes" that also has an action raised must be marked "Yes with action" and shown in a separate count, because the example reports 100% scores while listing multiple actions.

## 4. Compliance task library

**87 tasks.** Seed files: `seed/fire_tasks.json` and `seed/fire_tasks.csv` (identical content to the table below). Frequency codes are in section 3. Sites use the Site IDs above. ⚠ = **verify** – the reference, clause, interval or applicability must be confirmed by the compliance specialist before the task is shown as 'verified' in production. Items without a clause number deliberately cite only the Act/standard name.

| ID | Task | Freq | Legal / standard ref | Role | Evidence | Sites | Verify |
|---|---|---|---|---|---|---|---|
| | **A. Statutory annual obligations (AU)** | | | | | | |
| FS-001 | Annual Occupier's Statement prepared, signed and kept available | A | Building Fire Safety Regulation 2008 (Qld) – occupier statement | SITE_LEAD | Signed statement PDF; supporting maintenance records | BDG,MKY | ⚠ Confirm clause and who may sign; confirm whether it applies to each Aletek building (building class/ occupancy) |
| FS-002 | Fire and evacuation plan in place for each building, kept in required form, reviewed annually | A | Building Fire Safety Regulation 2008 (Qld); AS 3745 | FIRE_SAFETY_ADVISER | Plan PDF with review date and sign-off | BDG,MKY | ⚠ Confirm clause/form requirements |
| FS-003 | Annual evacuation practice conducted and recorded | A | Building Fire Safety Regulation 2008 (Qld); AS 3745 | CHIEF_WARDEN | Drill record, attendance, time-to-evacuate, debrief actions | BDG,MKY,RUT,PER | ⚠ Confirm Qld clause; NSW/WA treated as AS 3745 best practice |
| FS-004 | General evacuation instructions given to occupants (induction and annual refresh) and records kept | A | Building Fire Safety Regulation 2008 (Qld); AS 3745 | SITE_LEAD | Induction records / attendance list | BDG,MKY,RUT,PER | ⚠ Confirm clause |
| FS-005 | First response evacuation instructions given to wardens/first-response persons and records kept | A | Building Fire Safety Regulation 2008 (Qld); AS 3745 | CHIEF_WARDEN | Training attendance register | BDG,MKY,RUT,PER | ⚠ Confirm clause |
| FS-006 | Evacuation coordination instructions given to chief/area wardens and records kept | A | Building Fire Safety Regulation 2008 (Qld); AS 3745 | CHIEF_WARDEN | Training attendance register | BDG,MKY,RUT,PER | ⚠ Confirm clause |
| FS-007 | Fire Safety Adviser appointed and details current | A | Building Fire Safety Regulation 2008 (Qld) – Fire Safety Adviser | SITE_LEAD | Appointment letter / qualification evidence | BDG,MKY | ⚠ Confirm whether Aletek buildings require a Fire Safety Adviser and the qualification requirement |
| FS-008 | Procedure for evacuating persons with special needs reviewed | A | Building Fire Safety Regulation 2008 (Qld); AS 3745 | FIRE_SAFETY_ADVISER | Procedure + PEEP register | BDG,MKY,RUT,PER |  |
| FS-009 | Plans reflect alternative building solutions (performance solutions), where any exist | A | NCC performance solutions; Building Fire Safety Regulation 2008 (Qld) | FIRE_SAFETY_ADVISER | Fire engineering report cross-check | BDG,MKY,RUT,PER | ⚠ Confirm requirement |
| FS-010 | Occupancy Notice compliance check (if issued by Commissioner) / overcrowding controls | A | Building Fire Safety Regulation 2008 (Qld) | SITE_LEAD | Notice copy / occupancy calc | BDG,MKY | ⚠ Confirm clause |
| FS-011 | Critical defect notice: rectify within the prescribed period and put interim measures in place | EVENT | Building Fire Safety Regulation 2008 (Qld) | SITE_LEAD | Notice, interim measures record, rectification invoice | BDG,MKY | ⚠ Confirm period (example audit uses one month) and clause |
| FS-012 | Approval documents and Certificate of Classification on file and available | A | Building Act 1975 (Qld); NCC | FACILITIES | Certificate copies | BDG,MKY,RUT,PER | ⚠ Confirm Qld references; WA/NSW equivalents |
| FS-013 | Fire safety installation maintenance records kept secure and available on request | A | Building Fire Safety Regulation 2008 (Qld); AS 1851 | SITE_LEAD | Records index (register view) | BDG,MKY,RUT,PER | ⚠ Confirm record-retention period |
| FS-014 | Unwanted alarm activations reviewed against prescribed average | M | Fire and Emergency Services Act 1990 (Qld) / Building Fire Safety Regulation 2008 (Qld) | SITE_LEAD | Alarm activation log, cause, actions | BDG,MKY | ⚠ Confirm 'prescribed average' value and clause |
| FS-015 | If FDAS is not monitored: manual call points signed 'Ring 000' | A | Building Fire Safety Regulation 2008 (Qld) | FACILITIES | Photo of signage | BDG,MKY | ⚠ Confirm requirement |
| FS-016 | Smoke alarms in sole-occupancy units (Class 2/3 accommodation only) | 6M | Qld smoke alarm legislation; AS 3786 | FACILITIES | Alarm test log | BDG,MKY | ⚠ Confirm applicability (not expected at Aletek sites) |
| | **B. NSW annual fire safety statement (Rutherford)** | | | | | | |
| FS-017 | Annual Fire Safety Statement (AFSS) issued by owner, assessed by competent fire safety practitioner, for each essential fire safety measure | A | Environmental Planning and Assessment (Development Certification and Fire Safety) Regulation 2021 (NSW) – annual fire safety statement | SITE_LEAD | AFSS PDF, practitioner assessment, certificates per measure | RUT | ⚠ Confirm clause numbers, due date (12 months from last statement), and who is the 'owner' |
| FS-018 | AFSS given to Fire and Rescue NSW and the council, and a copy displayed in the building | A | EP&A (Development Certification and Fire Safety) Regulation 2021 (NSW) | SITE_LEAD | Submission confirmation; photo of display | RUT | ⚠ Confirm recipients and display requirement |
| FS-019 | Fire safety schedule reviewed against building; essential fire safety measures register current | A | EP&A (Development Certification and Fire Safety) Regulation 2021 (NSW) | FIRE_SAFETY_ADVISER | Schedule copy; measures register | RUT | ⚠ Confirm |
| FS-020 | Supplementary fire safety statement after Fire Safety Order or relevant work | EVENT | EP&A (Development Certification and Fire Safety) Regulation 2021 (NSW) | SITE_LEAD | Supplementary statement | RUT | ⚠ Confirm triggers |
| FS-021 | Practitioner assessment of each essential fire safety measure to AS 1851 / relevant standards | A | EP&A Regulation 2021 (NSW); AS 1851 | FIRE_CONTRACTOR | Assessment report | RUT | ⚠ Confirm standards required per measure |
| | **C. WA fire safety (Perth)** | | | | | | |
| FS-022 | Fire safety installation maintenance regime confirmed against local government / building approval conditions | A | Building Act 2011 (WA); Building Regulations 2012 (WA); NCC; Fire and Emergency Services Act 1998 (WA) | SITE_LEAD | Approval conditions checklist; contractor reports | PER | ⚠ WA has no known direct equivalent of Qld occupier statement or NSW AFSS – confirm with adviser |
| FS-023 | Confirm DFES monitored-alarm / false-alarm arrangements and fees | A | Fire and Emergency Services Act 1998 (WA); DFES requirements | FACILITIES | Monitoring contract; alarm log | PER | ⚠ Confirm current DFES requirements |
| | **D. Fire protection equipment – AS 1851 routine service (AU)** | | | | | | |
| FS-024 | Portable fire extinguishers – monthly in-house visual check (present, accessible, tag, pressure) | M | AS 1851; AS 2444 | FIRE_WARDEN | Checklist + photo | BDG,MKY,RUT,PER | ⚠ Confirm monthly frequency is AS 1851 vs best practice |
| FS-025 | Portable fire extinguishers – 6-monthly service by competent technician (service tag/punch mark) | 6M | AS 1851 | FIRE_CONTRACTOR | Service report / tag photo | BDG,MKY,RUT,PER |  |
| FS-026 | Portable fire extinguishers – 5-yearly pressure/hydrostatic test (type dependent) | 5Y | AS 1851 | FIRE_CONTRACTOR | Test certificate by serial | BDG,MKY,RUT,PER | ⚠ Confirm intervals by extinguisher type |
| FS-027 | Extinguisher selection and location audit (type for hazard, max height 1200 mm for handle, unobstructed, signed) | A | AS 2444 | FIRE_SAFETY_ADVISER | Layout plan, audit sheet | BDG,MKY,RUT,PER | ⚠ Confirm height limit values |
| FS-028 | Fire blankets – inspect, mounted and signed correctly | 6M | AS 1851; AS 2444 | FIRE_WARDEN | Checklist + photo | BDG,MKY,RUT,PER | ⚠ Confirm frequency and mounting heights |
| FS-029 | Fire hose reels – service by competent contractor | 6M | AS 1851; AS 2441 | FIRE_CONTRACTOR | Service report | BDG,MKY,RUT,PER | ⚠ Confirm frequency |
| FS-030 | Fire hose reels – 5-yearly hose test and indicator signs present | 5Y | AS 1851; AS 2441 | FIRE_CONTRACTOR | Test certificate | BDG,MKY,RUT,PER | ⚠ Confirm interval |
| FS-031 | Fire detection and alarm system (FDAS) – monthly check: no faults/isolations at panel | M | AS 1851; AS 1670.1 | FIRE_WARDEN | Panel photo + log | BDG,MKY,RUT,PER | ⚠ Confirm frequency |
| FS-032 | FDAS – 6-monthly and annual service/test by contractor (detectors, call points, sounders) | 6M | AS 1851; AS 1670.1 | FIRE_CONTRACTOR | Service report with device test list | BDG,MKY,RUT,PER | ⚠ Confirm what is tested at 6M vs annual |
| FS-033 | FDAS – monitoring/brigade connection test | 6M | AS 1670.3; AS 1851 | FIRE_CONTRACTOR | Test record | BDG,MKY,RUT,PER | ⚠ Confirm frequency |
| FS-034 | Emergency warning and intercom system (EWIS) – service and test; confirm 'auto' mode, no zones isolated | 6M | AS 1670.4; AS 2220; AS 1851 | FIRE_CONTRACTOR | Service report | BDG,MKY,RUT,PER | ⚠ Confirm applicability and standard (AS 2220 vs AS 1670.4) |
| FS-035 | Automatic fire sprinkler system – routine inspection and service (booster, valves, gauges) | M | AS 2118.1; AS 1851 | FIRE_CONTRACTOR | Service report | BDG,MKY,RUT,PER | ⚠ Confirm weekly/monthly/quarterly/annual breakdown; applicable only where installed |
| FS-036 | Fire hydrant system – booster assembly undamaged, hydrants operable | 6M | AS 2419.1; AS 1851 | FIRE_CONTRACTOR | Service report; photo of booster/frame | BDG,MKY,RUT,PER | ⚠ Confirm frequency; applicable only where installed |
| FS-037 | Fire hydrant/sprinkler pumpsets – run test | W | AS 2941; AS 1851 | FIRE_CONTRACTOR | Run log | BDG,MKY,RUT,PER | ⚠ Confirm frequency; applicable only where installed |
| FS-038 | Stairwell pressurisation system – test | 6M | AS/NZS 1668.1; AS 1851 | FIRE_CONTRACTOR | Test report | BDG,MKY,RUT,PER | ⚠ Confirm frequency; where installed |
| FS-039 | Smoke and heat ventilation / smoke exhaust – test | 6M | AS/NZS 1668.1; AS 1851 | FIRE_CONTRACTOR | Test report | BDG,MKY,RUT,PER | ⚠ Confirm frequency; where installed |
| FS-040 | Standby power supply (generator) for fire systems – run test on load | M | AS 1851; AS 3010 (verify) | FACILITIES | Run log | BDG,MKY,RUT,PER | ⚠ Confirm standard and frequency; where installed |
| FS-041 | Emergency lift – fire service control test | 6M | AS 1851; AS 1735 series | LIFT_CONTRACTOR | Test report | BDG,MKY,RUT,PER | ⚠ Confirm frequency; where installed |
| FS-042 | Emergency lighting and exit signs – monthly visual and 6-monthly functional (discharge) test | 6M | AS/NZS 2293.2; AS 1851 | FACILITIES | Test log per luminaire | BDG,MKY,RUT,PER | ⚠ Confirm test types and frequencies, including full-duration test |
| FS-043 | Fire doors / smoke doors and fire walls – inspection (unobstructed, undamaged, no unprotected penetrations) | 6M | AS 1851; AS 1905.1; AS 4072.1 | FIRE_CONTRACTOR | Inspection report + photos | BDG,MKY,RUT,PER | ⚠ Confirm frequency and standards |
| FS-044 | Fire dampers – inspection | A | AS 1851; AS 1682 series | FIRE_CONTRACTOR | Inspection report | BDG,MKY,RUT,PER | ⚠ Confirm frequency; where installed |
| FS-045 | Evacuation diagrams and exit signage – check content, orientation, fastened | Q | AS 3745; AS 2293.1 | FIRE_WARDEN | Photo per diagram | BDG,MKY,RUT,PER | ⚠ Confirm AS 3745 clause for diagrams |
| FS-046 | Evacuation routes and final exits clear for 2 m; exit door hardware correct and unlocked | M | NCC; Building Fire Safety Regulation 2008 (Qld); OSHA 1910.37 (US) | FIRE_WARDEN | Walk-through checklist + photos | BDG,MKY,RUT,PER | ⚠ Confirm 'clear 2 m' reference |
| FS-047 | Fire protection contractor licensing/accreditation verified | A | Qld QBCC licensing; NSW accredited practitioner (fire safety); WA licensing (verify) | FACILITIES | Licence copies | BDG,MKY,RUT,PER | ⚠ Confirm licence classes per state |
| | **E. Fire risk management (AU)** | | | | | | |
| FS-048 | Documented fire risk assessment (ignition sources, combustibles, hot surfaces – exhaust/DPF testing, batteries) | A | WHS Act 2011 / WHS Regulation risk management (Qld, NSW); WHS Act 2020 (WA); AS 3745 | SITE_LEAD | Risk assessment record | BDG,MKY,RUT,PER | ⚠ Confirm WA citation |
| FS-049 | Hot work permits issued and closed out (welding, grinding, cutting) | EVENT | AS 1674.1; WHS Regulation | SITE_LEAD | Permit + fire watch sign-off | BDG,MKY,RUT,PER |  |
| FS-050 | Flammable liquids and gas cylinder storage inspection (cabinet labels, segregation, quantities) | M | AS 1940; AS 4332; AS/NZS 1596 | SITE_LEAD | Inspection sheet + photos | BDG,MKY,RUT,PER | ⚠ Confirm applicable standards by substance |
| FS-051 | Housekeeping and ignition-source walk (e.g. appliances, oily rags in covered metal containers) | M | WHS Regulation; AS 1940 | FIRE_WARDEN | Checklist + photos | BDG,MKY,RUT,PER |  |
| FS-052 | Lithium-ion/battery charging areas inspected; damaged or swollen batteries removed | M | WHS risk management; manufacturer instructions | SITE_LEAD | Inspection record | BDG,MKY,RUT,PER | ⚠ No mandatory Australian standard confirmed – insurer/manufacturer guidance |
| FS-053 | Thermographic survey of switchboards | A | Insurer guidance; AS/NZS 3000 (verify) | ELECTRICIAN | Thermography report | BDG,MKY,RUT,PER | ⚠ Not confirmed as mandatory – best practice |
| FS-054 | Full-site fire safety audit (use inspection checklist template) | A | Internal programme; AS 1851; AS 3745 | FIRE_SAFETY_ADVISER | Completed inspection with score and actions | BDG,MKY,RUT,PER |  |
| FS-055 | Warden roster reviewed; Emergency Control Organisation (ECO) refresher training | A | AS 3745 | CHIEF_WARDEN | Roster; training certificates | BDG,MKY,RUT,PER | ⚠ Confirm refresher interval |
| FS-056 | ECO roster/contact list reviewed after staff changes | Q | AS 3745 | CHIEF_WARDEN | Updated roster | BDG,MKY,RUT,PER |  |
| FS-057 | Fire-brigade liaison / pre-incident plan and site plan provided | A | Fire and Emergency Services legislation (state) – verify | SITE_LEAD | Plan and confirmation | BDG,MKY,RUT,PER | ⚠ Confirm requirement per state |
| FS-058 | Fire safety installations register and schedule updated | A | AS 1851; state requirements | FIRE_SAFETY_ADVISER | Register export | BDG,MKY,RUT,PER |  |
| | **F. El Paso TX and US sites – OSHA / NFPA** | | | | | | |
| FS-059 | Portable extinguishers – monthly visual inspection | M | OSHA 1910.157(e); NFPA 10 | FIRE_WARDEN | Checklist + tag | ELP,DEN,LAX,SFO |  |
| FS-060 | Portable extinguishers – annual maintenance check with tag | A | OSHA 1910.157(e); NFPA 10 | FIRE_CONTRACTOR | Maintenance tag and report | ELP,DEN,LAX,SFO |  |
| FS-061 | Portable extinguishers – 6-year maintenance (stored-pressure dry chemical) and hydrostatic tests | 6Y | NFPA 10; OSHA 1910.157(f) | FIRE_CONTRACTOR | Test record by serial | ELP,DEN,LAX,SFO | ⚠ Confirm hydrostatic intervals (5/12 year) by type |
| FS-062 | Extinguisher placement and travel-distance review | A | OSHA 1910.157(d); NFPA 10 | PROD_SUPERVISOR | Floor plan markup | ELP |  |
| FS-063 | Employee extinguisher training (on hire and annually) where employees are expected to use extinguishers | A | OSHA 1910.157(g) | PROD_SUPERVISOR | Training roster | ELP | ⚠ Confirm whether ELP is 'defend in place' or 'total evacuation' policy |
| FS-064 | Emergency Action Plan written, reviewed and communicated | A | OSHA 1910.38 | HSEQ_MANAGER | EAP document, employee acknowledgement | ELP,DEN,LAX,SFO |  |
| FS-065 | Evacuation drill conducted and recorded | A | OSHA 1910.38; NFPA 101; local fire code (verify) | PROD_SUPERVISOR | Drill record, times, debrief | ELP,DEN,LAX,SFO | ⚠ OSHA 1910.38 does not state drill frequency – confirm local fire code/NFPA 101 requirement |
| FS-066 | Fire Prevention Plan reviewed (hazards, housekeeping, maintenance of heat-producing equipment) | A | OSHA 1910.39 | HSEQ_MANAGER | Plan document | ELP,DEN,LAX,SFO |  |
| FS-067 | Exit routes: clear, unlocked, lit, marked | M | OSHA 1910.37; NFPA 101 | PROD_SUPERVISOR | Checklist + photos | ELP,DEN,LAX,SFO |  |
| FS-068 | Employee alarm system – testing | A | OSHA 1910.165 | FACILITIES | Test record | ELP,DEN,LAX,SFO | ⚠ Confirm tested intervals (manual devices vs supervised systems) |
| FS-069 | Fire detection system – inspection, test and maintenance | A | OSHA 1910.164; NFPA 72 | FIRE_CONTRACTOR | ITM report | ELP,DEN,LAX,SFO | ⚠ Confirm frequency by component (annual / semi-annual) |
| FS-070 | Fire alarm monitoring – signal transmission test to central station | Q | NFPA 72 | FIRE_CONTRACTOR | Test record | ELP,DEN,LAX,SFO | ⚠ Confirm interval |
| FS-071 | Automatic sprinkler system – weekly/monthly gauge, valve and control inspection | M | NFPA 25; OSHA 1910.159 | FACILITIES | Inspection record | ELP | ⚠ Confirm frequencies by component; where installed |
| FS-072 | Sprinkler – quarterly alarm/waterflow device test | Q | NFPA 25 | FIRE_CONTRACTOR | Test record | ELP | ⚠ Confirm; where installed |
| FS-073 | Sprinkler – annual inspection and main drain test | A | NFPA 25 | FIRE_CONTRACTOR | Inspection report | ELP | ⚠ Confirm; where installed |
| FS-074 | Sprinkler – 5-year internal pipe/ check valve inspection | 5Y | NFPA 25 | FIRE_CONTRACTOR | Report | ELP | ⚠ Confirm; where installed |
| FS-075 | Fire pump – weekly/monthly run test and annual flow test | M | NFPA 25 | FIRE_CONTRACTOR | Run log; flow test report | ELP | ⚠ Confirm weekly vs monthly by driver type; where installed |
| FS-076 | Standpipe and hose systems – inspection and test | A | OSHA 1910.158; NFPA 25 | FIRE_CONTRACTOR | Report | ELP | ⚠ Confirm hose test interval; where installed |
| FS-077 | Private fire hydrants – annual operation and flow check | A | NFPA 25 | FIRE_CONTRACTOR | Report | ELP | ⚠ Confirm; where installed |
| FS-078 | Emergency lighting – monthly 30-second and annual 90-minute test | M | NFPA 101 | FACILITIES | Test log | ELP,DEN,LAX,SFO | ⚠ Confirm section and intervals |
| FS-079 | Fire doors – annual inspection | A | NFPA 80 | FIRE_CONTRACTOR | Inspection report | ELP,DEN,LAX,SFO | ⚠ Confirm |
| FS-080 | Emergency/standby generator – weekly inspection, monthly load run | M | NFPA 110 | FACILITIES | Run log | ELP | ⚠ Confirm; where installed |
| FS-081 | Fixed extinguishing systems (paint booth/kitchen hood/clean agent) – semi-annual service | 6M | OSHA 1910.160; NFPA 17 / 96 / 2001 | FIRE_CONTRACTOR | Service tag + report | ELP | ⚠ Confirm which systems exist at ELP and the standard for each |
| FS-082 | Hot work permit program | EVENT | OSHA 1910.252(a); NFPA 51B | PROD_SUPERVISOR | Permit + fire watch sign-off | ELP | ⚠ Confirm citation |
| FS-083 | Flammable liquid storage and handling inspection | M | OSHA 1910.106; NFPA 30 | PROD_SUPERVISOR | Inspection sheet | ELP |  |
| FS-084 | Powered industrial truck battery charging area inspection (fire/ventilation/eyewash) | M | OSHA 1910.178(g) | PROD_SUPERVISOR | Checklist | ELP |  |
| FS-085 | Fire risk assessment / insurer loss-control survey actions reviewed | A | Insurer survey; NFPA 101 | HSEQ_MANAGER | Report, action list | ELP,DEN,LAX,SFO |  |
| FS-086 | Local fire code (AHJ) – El Paso Fire Department inspection, operational permits and certificates current | A | International Fire Code as adopted by City of El Paso (verify) | HSEQ_MANAGER | Permit/inspection reports | ELP | ⚠ Confirm adopted code edition and permits needed |
| FS-087 | Office sites: obtain landlord's annual fire/life-safety inspection certificates and run building evacuation drill | A | Local fire code (Denver, Los Angeles, San Francisco) – verify | SITE_LEAD | Landlord certificate copies | DEN,LAX,SFO | ⚠ Confirm local code requirements (CA/CO are different from Texas) |


The app must show verify tasks with an amber 'Verify' badge and let HSEQ_MANAGER clear the flag (recording who verified, when, and the source) – the flag must not be silently removable by a site user.

## 5. Annual schedule and workflow logic

**Annual calendar view.** (a) Year grid: rows = tasks grouped by category, columns = months, cells coloured by status, filter by site/jurisdiction/role/frequency; (b) month/week list; (c) per-site "compliance year" view for the financial year or calendar year (configurable; US OSHA items are calendar-year, AU items default to 1 July–30 June or each statute's own anniversary, e.g. NSW AFSS 12 months from last statement). Sticky 'today' marker. Drag to move a non-statutory due date (statutory due dates are locked and require a reason to change).

**Recurrence generation.** A nightly job (and on-demand "Generate year" button) creates TaskInstances for the next 12 months per site from active templates using: `due = anchor_date + n × interval`. Anchor = last completed date for service-based tasks (AS 1851/NFPA items roll from the last service date, not the calendar) or fixed calendar date for statutory items (e.g. OSHA 300A posting window 1 Feb–30 Apr, EPCRA Tier II 1 March). Event-driven tasks (EVENT) are created manually or by trigger (e.g. critical defect notice received, hot work permit raised). Idempotent: never create duplicates for the same template/site/period.

**Status and due/overdue logic.**

| State | Rule |
|---|---|
| Not started | today < window_open_date |
| Open | window_open_date ≤ today ≤ due_date, no completion |
| Due soon | open and due within the reminder lead time (default: 30 days annual, 14 quarterly/6M, 7 monthly, 2 weekly) |
| Overdue | today > due_date and not Done / N/A |
| Done | completed with required evidence and (where flagged) HSEQ approval |
| Not applicable | approved by HSEQ_MANAGER with reason; asset flag off |

A task cannot be set to Done without the minimum evidence (count, type, and `expires_on` for certificates). A failed result automatically raises an Action. Overdue statutory tasks are shown red and escalate to HSEQ_MANAGER after 7 days.

**Evidence upload.** Drag/drop and mobile camera upload, up to 50 MB per file; store in SharePoint/Blob with a virus scan; each file linked to a task and optionally to an Asset serial; EXIF timestamp and uploader are captured. Evidence is immutable once approved (replace creates a new version).

**Action register.** Same status/priority model as the example (To do, In progress, Done; Low/Medium/High) plus Critical and Verified; every Action needs an owner and due date, due dates default by priority (Critical 24 h, High 7 days, Medium 30, Low 90 – configurable). Closure needs evidence and verification by someone other than the assignee. Repeat findings (same question or asset in the previous audit) are flagged automatically.

## 6. Dashboards and KPIs

- Global: compliance % (tasks done on time ÷ tasks due), overdue count, due next 30 days, open actions by priority, repeat findings, by site and by jurisdiction.
- Site: this month's task list, year grid, last audit score and trend, open actions aging.
- Leading KPIs: % on-time completion; mean days overdue; evidence completeness %; actions closed within SLA; audit score trend; drills done vs planned.
- Fire: extinguishers/devices serviced vs due; FDAS faults/unwanted alarms per site; evacuation drill dates; AFSS/occupier statement status per building; critical defect notices open.
- Traffic lights: green ≥ 95%, amber 85–94%, red < 85% (configurable). Include a "Verify" count so William sees unverified legal references.

## 7. Reporting, export and notifications

- **Excel export** (xlsx, one workbook): Task library, Task instances (filtered), Action register, Annual schedule grid, Evidence index. Use a server library (e.g. ExcelJS) – no manual copy.
- **PDF report** per site/period/audit in the layout of the example: title block (audit title, document no., site, conducted on, prepared by, personnel, score, flagged items, actions), actions summary, then sections with answers and photos, sign-off. Document numbering `FIRE-<SITE>-<YYYY>-<nnn>` (confirm convention against AIMS).
- **Optional SharePoint export:** write the xlsx/PDF to a SharePoint document library via Microsoft Graph; never overwrite published controlled documents – write only to a designated 'Compliance Records' folder.
- **Notifications:** email via Microsoft Graph / Outlook and in-app; Teams channel message optional. Triggers: task window opens, due soon, overdue, escalation, action due, evidence expiring (certificates 60/30 days), new Verify flag. Daily digest per user; weekly summary to HSEQ_MANAGER. Quiet hours by timezone (AEST (Queensland has no daylight saving), AEST/AEDT for NSW, AWST for WA, US Mountain Time for El Paso and Denver, US Pacific Time for LA/SF; store timestamps in UTC).
- Retention: records kept per longest applicable rule (OSHA 300 logs 5 years; AU records 5+ years – verify); no hard delete.

## 8. Suggested tech stack (Microsoft-friendly, simple)

- Front end: React + TypeScript (Vite), a component library (Fluent UI React v9 recommended), TanStack Table, FullCalendar or a custom year-grid; PWA for phone camera upload.
- Back end: Node (Express/NestJS) or ASP.NET Core minimal API; REST/JSON; background jobs with a cron (node-cron / Azure Functions timer).
- Database: Azure SQL (or SQLite/Postgres for phase 1); migrations via Prisma or EF Core.
- Auth: Microsoft Entra ID (single sign-on, MSAL) with guest access for contractors.
- Storage: Azure Blob or SharePoint (Graph) for evidence.
- Email/Teams: Microsoft Graph.
- Hosting: Azure App Service or Static Web Apps + Functions.
- Export: ExcelJS (xlsx), a PDF renderer (Puppeteer or QuestPDF).
- Seed: load `seed/sites.json` and `seed/fire_tasks.json` on first run; the library must be editable in an admin screen with versioning.

## 9. Seed data

Provided as files (also described above): `seed/sites.json`, `seed/fire_tasks.json`, `seed/fire_tasks.csv`. Checklist question seeds are to be extracted from the example report text in `reference/` into `seed/fire_checklist.json`.

Sites seed (JSON):
```json
[{"id": "BDG", "name": "Bundaberg (Head Office)", "country": "AU", "jurisdiction": "QLD"}, {"id": "MKY", "name": "Mackay", "country": "AU", "jurisdiction": "QLD"}, {"id": "RUT", "name": "Rutherford", "country": "AU", "jurisdiction": "NSW"}, {"id": "PER", "name": "Perth", "country": "AU", "jurisdiction": "WA"}, {"id": "ELP", "name": "El Paso", "country": "US", "jurisdiction": "TX_US_FED"}, {"id": "DEN", "name": "Denver", "country": "US", "jurisdiction": "US_FED"}, {"id": "LAX", "name": "Los Angeles", "country": "US", "jurisdiction": "US_FED"}, {"id": "SFO", "name": "San Francisco", "country": "US", "jurisdiction": "US_FED"}]
```
First task seed entry (shape):
```json
{
 "id": "FS-001",
 "category": "A. Statutory annual obligations (AU)",
 "title": "Annual Occupier's Statement prepared, signed and kept available",
 "frequency": "A",
 "legal_ref": "Building Fire Safety Regulation 2008 (Qld) \u2013 occupier statement",
 "role": "SITE_LEAD",
 "evidence": "Signed statement PDF; supporting maintenance records",
 "sites": [
  "BDG",
  "MKY"
 ],
 "verify": true
}
```

## 10. Acceptance criteria

1. Admin can create all 8 sites with jurisdiction tags and asset flags; the library loads from seed with 87 tasks.
2. "Generate year" for a site creates the correct instances (right frequency, anchor and due date) and re-running creates no duplicates.
3. A task for a jurisdiction/site not in its `sites` list, or with an asset flag off, never appears.
4. Status moves to Overdue the day after the due date; statutory due dates cannot be edited without a reason; overdue statutory tasks escalate to HSEQ_MANAGER after 7 days.
5. A task cannot be marked Done without the minimum evidence; certificate evidence stores expiry and triggers expiry reminders.
6. A failed result or 'No' inspection answer raises an Action with owner, priority and due date; actions cannot be closed without evidence and independent verification.
7. The inspection score matches the example's rule (Yes ÷ (Yes+No), N/A excluded) and reproduces the example reports' scores from their data (42/45 and 145/145).
8. Year-grid view filters by site, jurisdiction, role and frequency and renders 600+ instances within 2 seconds.
9. Excel and PDF exports contain all fields listed in section 7; PDF layout matches the example's sections.
10. Email notifications are sent through Microsoft Graph for due soon, overdue and escalations; a daily digest is produced.
11. Role rules are enforced: Production Supervisor sees only ELP; contractors only their tasks; Internal Auditor cannot edit controls under audit; every change appears in the audit log.
12. Tasks flagged 'verify' show an amber badge; only HSEQ_MANAGER can clear it, with source recorded.
13. Accessible on mobile (camera upload) and works on current Edge/Chrome/Safari.

## 11. Phased build plan

| Phase | Scope | Exit check |
|---|---|---|
| 0 Setup (1 wk) | Repo, Entra SSO, DB, seed load, CI | Seed loads 87 tasks and 8 sites |
| 1 Core (3 wks) | Sites/roles, task library admin, recurrence engine, task list, evidence upload, status/overdue logic | Acceptance 1–5 |
| 2 Actions & inspections (2 wks) | Checklist runner with scoring and photos, action register, repeat findings | Acceptance 6–7 |
| 3 Calendar & dashboards (2 wks) | Year grid, month view, KPIs, site and global dashboards | Acceptance 8 |
| 4 Reports & notifications (2 wks) | Excel/PDF, SharePoint export option, Graph email/Teams | Acceptance 9–10 |
| 5 Hardening (1 wk) | Role tests, audit log, accessibility, load test, UAT with William and one site lead per country | Acceptance 11–13 |
| 6 Go-live | Compliance specialist clears 'verify' items; pilot at Mackay (AU) and ELP (US), then roll out | All verify items resolved or accepted |

## 12. Gaps vs example

**What the example is.** The attached document is a completed one-off SafetyCulture-style *Building Fire Safety Compliance Audit* for Bundaberg (5 Jun 2026, 42/45, 4 actions): 26 numbered sections following the Qld building fire safety audit structure (building details, previous audit, evacuation routes, exit doors, fire/smoke doors, signs, occupancy, maintenance of fire safety installations, critical defects, evacuation planning, approval documents, annual occupier's statement, record security) with Yes/No/N-A answers, photos, and an action list. It is a record of *one inspection*, not a scheduling tool.

**What the example lacks that this spec adds**
1. No schedule, calendar or recurrence – no way to know what is due next or what is overdue.
2. Single site, single jurisdiction (Qld) – spec adds NSW (AFSS), WA, and US (OSHA/NFPA) with jurisdiction tags.
3. No NFPA / OSHA / NSW EP&A content and no references per question – spec lists legal/standard reference per task.
4. No asset-level servicing (extinguisher serials, 5-yearly tests, per-device records) – spec adds Asset entity.
5. Evidence only as photos – spec requires typed evidence (service report, certificate, drill record) with expiry.
6. Actions have no root cause, closure evidence or independent verification; due dates are ad hoc (e.g. all low priority).
7. No roll-up across sites, KPIs, trends, or export beyond the PDF.
8. Questions often shown 'N/A' for whole systems (sprinklers, pumpsets, stairwell pressurisation, etc.); spec uses asset flags so non-applicable tasks do not generate.
9. Scoring artefacts: section 5 shows 0/1 (0%) with other questions N/A; numbering inconsistencies (e.g. '4.' vs '4.1', '23.15' used twice, 12.2 absent); 10.2 answered 'No' but 'Flagged items: 0'. Spec uses deterministic scoring and unique question codes.
10. No contractor access, no notifications, no role-based sign-off, no audit log.
11. The example does not cover hot work, flammable storage, battery charging, thermographic scanning or fire risk assessment – added as best practice (the example's actions reference a toaster on a stove and ceiling vent, both housekeeping/fire risk).

**Legal uncertainty (all marked ⚠ verify in the library; do not publish as verified until cleared)**
- Exact clause numbers of the Building Fire Safety Regulation 2008 (Qld) for occupier statement, fire and evacuation plan, drills, instructions, Fire Safety Adviser, occupancy notice, critical defect notice (period), unwanted alarm 'prescribed average'.
- NSW EP&A (Development Certification and Fire Safety) Regulation 2021 clause numbers, AFSS submission recipients, and supplementary statement triggers.
- WA: no confirmed equivalent annual statement; DFES/local government requirements.
- AS 1851 / AS 2293.2 / AS 1670 / AS 2118.1 / AS 2419.1 intervals and test types – the spec uses commonly understood intervals; confirm against current editions (the AS 1851 edition in force, AS/NZS 2293.2:2019).
- NFPA 10/25/72/80/101/110 intervals and section numbers; the El Paso adopted fire code and permits; OSHA 1910.165 test intervals; OSHA 1910.38 does not state a drill frequency.
- Whether Denver, LA and SF offices need building-level tasks (leased offices; California is Cal/OSHA state plan).
- Applicability of fire systems at each Aletek site (sprinklers, hydrants, fixed systems) – asset survey needed.
