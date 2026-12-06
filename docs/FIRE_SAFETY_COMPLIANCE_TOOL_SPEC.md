# Annual Fire Safety Compliance Tool – Build Specification

*Prepared for Aletek (William Rieck, Global HSEQ Manager) to hand to Claude Code. Draft v0.2, 6 Dec 2026. Legal references were reviewed by Compliance Watch on 6 Dec 2026 (`VERIFY_RESULTS.md`): 116 confirmed, 29 corrected and applied, 35 marked **site fact needed** (see `SITE_FACTS_NEEDED.md`). Aletek makes thermal blankets, exhausts, DPFs and sound suppression for mining. Document-system context: AIMS (numbers like ALK-SOP-046, ELP-USA-ALK-SOP-045) – link tasks to AIMS document numbers via an optional `aims_doc_ref` field on TaskTemplate.*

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

Each site has a `jurisdiction` tag that selects which legal references apply. Tags: **QLD**, **NSW**, **WA**, **TX_US_FED** (Texas, federal OSHA). Denver, Los Angeles and San Francisco are tagged **US_FED** with a state note: California is a Cal/OSHA state-plan state (California Fire Code plus city amendments; state posters). Colorado and Texas are federal-OSHA states for private employers; Colorado still requires state labour and workers' compensation posters in addition to the federal OSHA poster.

| Site ID | Site | Country | Jurisdiction tag | Type |
|---|---|---|---|---|
| BDG | Bundaberg (Head Office) | AU | QLD | Office + 2 commercial/industrial buildings |
| MKY | Mackay | AU | QLD | Branch / operations (John Vella Drive) |
| RUT | Rutherford | AU | NSW | Operations |
| PER | Perth | AU | WA | Operations |
| ELP | El Paso | US | TX_US_FED | Only US manufacturing site |
| DEN | Denver | US | US_FED | Office (Colorado; federal OSHA plus state labour/workers' compensation posters) |
| LAX | Los Angeles | US | US_FED | Office (California; Cal/OSHA state plan) |
| SFO | San Francisco | US | US_FED | Office (California; Cal/OSHA state plan) |

Rules: (1) A library task has a `sites` list; instances are generated only for sites in that list **and** where the site's `asset_flags` allow it (e.g. `has_sprinklers`, `has_hydrants`, `has_fire_pump`, `has_generator`, `has_lift`, `has_stairwell_pressurisation`, `has_ewis`). Tasks marked "where installed" must be gated by an asset flag. (2) Site addresses and building classes are TBC and must be captured on onboarding (building class, floor area, accommodation units Y/N, FDAS monitored Y/N). (3) Every task shows its jurisdiction badge and reference text.

## 3. Data model

Use these entities (relational; SQL Server/Azure SQL or SQLite for the first phase).

- **Site**(id, name, country, jurisdiction, type, address, building_class, floor_area_m2, asset_flags JSON, active)
- **User**(id, name, email, entra_object_id) and **SiteRole**(user_id, site_id, role_code)
- **TaskTemplate** (the library): id (`FS-001`), category, title, frequency_code, interval (months or days), additional_intervals[], legal_ref, role_code, evidence_required (text + min_files), sites[], asset_condition, frequency_from_site_setting, frequency_map, flag (`''` | `site_fact_needed` | `verify`), site_fact_keys[], notes, active, version, last_reviewed_on, reviewed_by (Compliance Watch review 6 Dec 2026)
- **SiteSetting**(site_id, key, value, needed, question, options, answered_on, answered_by) — configurable per-site facts. Tasks with `flag=site_fact_needed` must **not** hard-code applicability, headcount, system presence, licence status, thresholds, drill frequency or certifier names. The recurrence engine reads SiteSetting (and `asset_flags`) to decide whether to generate a task, which frequency to use, and whom to assign. Unanswered site facts appear on a 'Site facts' screen and as an amber **Site fact needed** badge; the related task may be generated as 'Pending configuration' and **does not count in on-time compliance %** until the fact is entered or the task is marked N/A. Catalogue: `seed/site_facts.json` and `SITE_FACTS_NEEDED.md`.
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
| 2M | Every 2 months | {"months": 2} |
| 2Y | 2-yearly | {"months": 24} |
| 10Y | 10-yearly | {"months": 120} |
| 3M | 3-monthly | {"months": 3} |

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

**88 tasks.** Seed files: `seed/fire_tasks.json` and `seed/fire_tasks.csv` (identical content to the table below). Frequency codes are in section 3. Sites use the Site IDs above. Compliance Watch reviewed the library on 6 Dec 2026 (see `VERIFY_RESULTS.md`): 116 rows confirmed, 29 corrected, 35 need a site fact from William. Confirmed items no longer carry a verify flag. Rows flagged **site fact needed** are driven by `SiteSetting` values (keys listed in the Flag column) — do not hard-code those values. A frequency shown as `M +6M,A,5Y` means generate the additional intervals as well.

| ID | Task | Freq | Legal / standard ref | Role | Evidence | Sites | Flag |
|---|---|---|---|---|---|---|---|
| | **A. Statutory annual obligations (AU)** | | | | | | |
| FS-001 | Annual Occupier's Statement prepared, signed and kept available | A | Building Fire Safety Regulation 2008 (Qld) s 55A; Queensland Development Code MP6.1 (yearly). Occupier prepares the statement, keeps it with the maintenance record for 2 years, and gives a copy to the Commissioner within 10 business days. Tenant signs if the building is tenanted; owner signs if owner-occupied or there is no occupier. | SITE_LEAD | Signed statement PDF; supporting maintenance records | BDG,MKY | site fact needed (occupier) |
| FS-002 | Fire and evacuation plan in place for each building, kept in required form, reviewed annually | A | Building Fire Safety Regulation 2008 (Qld); AS 3745 | FIRE_SAFETY_ADVISER | Plan PDF with review date and sign-off | BDG,MKY |  |
| FS-003 | Annual evacuation practice conducted and recorded | A | Building Fire Safety Regulation 2008 (Qld); AS 3745 | CHIEF_WARDEN | Drill record, attendance, time-to-evacuate, debrief actions | BDG,MKY,RUT,PER |  |
| FS-004 | General evacuation instructions given to occupants (induction and annual refresh) and records kept | A | Building Fire Safety Regulation 2008 (Qld); AS 3745 | SITE_LEAD | Induction records / attendance list | BDG,MKY,RUT,PER |  |
| FS-005 | First response evacuation instructions given to wardens/first-response persons and records kept | 2Y | Building Fire Safety Regulation 2008 (Qld) s 36 (not more than 2 years, and within 1 month of starting work); s 37 for high-occupancy buildings (RTO or the Fire Safety Adviser); AS 3745 | CHIEF_WARDEN | Training attendance register | BDG,MKY,RUT,PER |  |
| FS-006 | Evacuation coordination instructions given to chief/area wardens and records kept | A | Building Fire Safety Regulation 2008 (Qld); AS 3745 | CHIEF_WARDEN | Training attendance register | BDG,MKY,RUT,PER |  |
| FS-007 | Fire Safety Adviser appointed and details current (high occupancy buildings only) | A | Building Fire Safety Regulation 2008 (Qld) s 34: occupier of a high occupancy building must appoint a person with a building fire safety qualification issued within the last 3 years. QFD: Class 2, 3, 5, 6, 7b, 8, 9a or 9b workplace where 30 or more workers are normally employed. One adviser may cover more than one building (s 34(2)). | SITE_LEAD | Appointment letter / qualification evidence | BDG,MKY | site fact needed (building_class, normal_headcount) |
| FS-008 | Procedure for evacuating persons with special needs reviewed | A | Building Fire Safety Regulation 2008 (Qld); AS 3745 | FIRE_SAFETY_ADVISER | Procedure + PEEP register | BDG,MKY,RUT,PER |  |
| FS-009 | Plans reflect alternative building solutions (performance solutions), where any exist | A | NCC performance solutions; Building Fire Safety Regulation 2008 (Qld) | FIRE_SAFETY_ADVISER | Fire engineering report cross-check | BDG,MKY,RUT,PER |  |
| FS-010 | Occupancy Notice compliance check (if issued by Commissioner) / overcrowding controls | A | Building Fire Safety Regulation 2008 (Qld) | SITE_LEAD | Notice copy / occupancy calc | BDG,MKY |  |
| FS-011 | Critical defect notice and required repairs: notice within 24 hours of the maintenance; complete any required repair or other corrective action no later than 1 month after the maintenance; put interim measures in place | EVENT | Building Fire Safety Regulation 2008 (Qld) ss 49, 53 and 54(4) | SITE_LEAD | Notice, interim measures record, rectification invoice | BDG,MKY |  |
| FS-012 | Approval documents and Certificate of Classification on file and available | A | Building Act 1975 (Qld); NCC | FACILITIES | Certificate copies | BDG,MKY,RUT,PER |  |
| FS-013 | Fire safety installation maintenance records kept secure and available on request | A | Building Fire Safety Regulation 2008 (Qld); AS 1851 | SITE_LEAD | Records index (register view) | BDG,MKY,RUT,PER |  |
| FS-014 | Unwanted alarm activations reviewed against Fire Services Act 1990 (Qld) s 146N (unacceptable if more than 4 and more than the gazetted average since the end of the last financial year) | A | Fire Services Act 1990 (Qld) s 146N (current title; 2024 rename — no longer Fire and Emergency Services Act) | SITE_LEAD | Alarm activation log, cause, actions | BDG,MKY |  |
| FS-015 | If FDAS is not monitored: manual call points signed 'Ring 000' | A | Building Fire Safety Regulation 2008 (Qld) | FACILITIES | Photo of signage | BDG,MKY |  |
| FS-016 | Smoke alarms in sole-occupancy units (Class 2/3 accommodation only) | 6M | Building Fire Safety Regulation 2008 (Qld) Part 5A (ss 55C–55E) and ss 47–48 — domestic dwellings and accommodation units, not typical industrial/office workplaces. AS 3786. | FACILITIES | Alarm test log | BDG,MKY | site fact needed (has_accommodation_sou) |
| | **B. NSW annual fire safety statement (Rutherford)** | | | | | | |
| FS-017 | Annual Fire Safety Statement (AFSS) issued by owner, assessed by competent fire safety practitioner, for each essential fire safety measure | A | Environmental Planning and Assessment (Development Certification and Fire Safety) Regulation 2021 (NSW) – annual fire safety statement | SITE_LEAD | AFSS PDF, practitioner assessment, certificates per measure | RUT |  |
| FS-018 | AFSS given to Fire and Rescue NSW and the council, and a copy displayed in the building | A | EP&A (Development Certification and Fire Safety) Regulation 2021 (NSW) | SITE_LEAD | Submission confirmation; photo of display | RUT |  |
| FS-019 | Fire safety schedule reviewed against building; essential fire safety measures register current | A | EP&A (Development Certification and Fire Safety) Regulation 2021 (NSW) | FIRE_SAFETY_ADVISER | Schedule copy; measures register | RUT |  |
| FS-020 | Supplementary fire safety statement after Fire Safety Order or relevant work | EVENT | EP&A (Development Certification and Fire Safety) Regulation 2021 (NSW) | SITE_LEAD | Supplementary statement | RUT |  |
| FS-021 | Practitioner assessment of each essential fire safety measure to AS 1851 / relevant standards | A | EP&A Regulation 2021 (NSW); AS 1851 | FIRE_CONTRACTOR | Assessment report | RUT |  |
| | **C. WA fire safety (Perth)** | | | | | | |
| FS-022 | Fire safety installation maintenance regime confirmed against local government / building approval conditions | A | Building Act 2011 (WA); Building Regulations 2012 (WA); NCC; Fire and Emergency Services Act 1998 (WA) | SITE_LEAD | Approval conditions checklist; contractor reports | PER |  |
| FS-023 | Confirm DFES monitored-alarm / false-alarm arrangements and fees | A | Fire and Emergency Services Act 1998 (WA); current DFES monitored-alarm terms and fee schedule. | FACILITIES | Monitoring contract; alarm log | PER | site fact needed (dfes_monitored_alarm) |
| | **D. Fire protection equipment – AS 1851 routine service (AU)** | | | | | | |
| FS-024 | Portable fire extinguishers – monthly in-house visual check (present, accessible, tag, pressure) — company / insurer practice | M | Company / insurer practice (not an AS 1851-2012 Table 1.11(A) routine-service activity). Companion legal service is FS-025 (6-monthly) and FS-026 (5-yearly). | FIRE_WARDEN | Checklist + photo | BDG,MKY,RUT,PER |  |
| FS-025 | Portable fire extinguishers – 6-monthly service by competent technician (service tag/punch mark) | 6M | AS 1851 | FIRE_CONTRACTOR | Service report / tag photo | BDG,MKY,RUT,PER |  |
| FS-026 | Portable fire extinguishers – 5-yearly pressure/hydrostatic test (type dependent) | 5Y | AS 1851 | FIRE_CONTRACTOR | Test certificate by serial | BDG,MKY,RUT,PER |  |
| FS-027 | Extinguisher selection and location audit (type for the hazard, mounting height per AS 2444, unobstructed, signed) | A | AS 2444 | FIRE_SAFETY_ADVISER | Layout plan, audit sheet | BDG,MKY,RUT,PER |  |
| FS-028 | Fire blankets – inspect, mounted and signed correctly | 6M | AS 1851; AS 2444 | FIRE_WARDEN | Checklist + photo | BDG,MKY,RUT,PER |  |
| FS-029 | Fire hose reels – service by competent contractor | 6M | AS 1851; AS 2441 | FIRE_CONTRACTOR | Service report | BDG,MKY,RUT,PER |  |
| FS-030 | Fire hose reels – annual service and indicator signs present | A | AS 1851-2012 Table 1.11(A) Section 9 (6-monthly and yearly only); AS 2441 | FIRE_CONTRACTOR | Test certificate | BDG,MKY,RUT,PER |  |
| FS-031 | Fire detection and alarm system (FDAS) – monthly check: no faults/isolations at panel | M | AS 1851; AS 1670.1 | FIRE_WARDEN | Panel photo + log | BDG,MKY,RUT,PER |  |
| FS-032 | FDAS – 6-monthly and annual service/test by contractor (detectors, call points, sounders) | 6M | AS 1851; AS 1670.1 | FIRE_CONTRACTOR | Service report with device test list | BDG,MKY,RUT,PER |  |
| FS-033 | FDAS – monitoring/brigade connection test | 6M | AS 1670.3; AS 1851 | FIRE_CONTRACTOR | Test record | BDG,MKY,RUT,PER |  |
| FS-034 | Emergency warning and intercom system (EWIS) – service and test; confirm 'auto' mode, no zones isolated | 6M | AS 1670.4 (current EWIS / emergency-warning standard); AS 1851 (6-monthly and yearly routine service) | FIRE_CONTRACTOR | Service report | BDG,MKY,RUT,PER |  |
| FS-035 | Automatic fire sprinkler system – monthly, 6-monthly, yearly and 5-yearly routine inspection and service (booster, valves, gauges) | M +6M,A,5Y | AS 1851-2012 Section 2 (monthly, 6-monthly, yearly, 5-yearly and longer); AS 2118.1 (installation) | FIRE_CONTRACTOR | Service report | BDG,MKY,RUT,PER |  |
| FS-036 | Fire hydrant system – monthly, 6-monthly and yearly inspection (booster assembly undamaged, hydrants operable), plus 5- and 10-yearly items | M +6M,A,5Y,10Y | AS 1851-2012 Section 4 (monthly, 6-monthly, yearly, plus 5- and 10-yearly items); AS 2419.1 (installation) | FIRE_CONTRACTOR | Service report; photo of booster/frame | BDG,MKY,RUT,PER |  |
| FS-037 | Fire hydrant/sprinkler pumpsets – monthly run test (and 6-monthly / yearly / 2-yearly service items) | M +6M,A,2Y | AS 1851-2012 Section 3 (monthly, 6-monthly, yearly, and a 2-yearly item); AS 2941 | FIRE_CONTRACTOR | Run log | BDG,MKY,RUT,PER |  |
| FS-038 | Stairwell pressurisation system – test | 6M | AS/NZS 1668.1; AS 1851 | FIRE_CONTRACTOR | Test report | BDG,MKY,RUT,PER |  |
| FS-039 | Smoke and heat ventilation / smoke exhaust – test | 6M | AS/NZS 1668.1; AS 1851 | FIRE_CONTRACTOR | Test report | BDG,MKY,RUT,PER |  |
| FS-040 | Standby power supply (generator) for fire systems – run test on load | M | AS 3010 (standby generator sets). Do not cite AS 1851 — emergency lighting, emergency lifts and standby generator sets are outside the scope of AS 1851-2012. | FACILITIES | Run log | BDG,MKY,RUT,PER |  |
| FS-041 | Emergency lift – fire service control test | 6M | AS 1735 series (and the lift-service regime). Do not cite AS 1851 — emergency lifts are outside the scope of AS 1851-2012. | LIFT_CONTRACTOR | Test report | BDG,MKY,RUT,PER |  |
| FS-042 | Emergency lighting and exit signs – 6-monthly discharge/duration test | 6M | AS/NZS 2293.2 (NSW Building Commission and the Standard’s own scope: emergency and exit lighting is not in AS 1851) | FACILITIES | Test log per luminaire | BDG,MKY,RUT,PER |  |
| FS-043 | Fire doors / smoke doors and fire walls – inspection (unobstructed, undamaged, no unprotected penetrations) | 6M | AS 1851; AS 1905.1; AS 4072.1 | FIRE_CONTRACTOR | Inspection report + photos | BDG,MKY,RUT,PER |  |
| FS-044 | Fire dampers – inspection | A | AS 1851; AS 1682 series | FIRE_CONTRACTOR | Inspection report | BDG,MKY,RUT,PER |  |
| FS-045 | Evacuation diagrams and exit signage – check content, orientation, fastened | Q | AS 3745; AS 2293.1 | FIRE_WARDEN | Photo per diagram | BDG,MKY,RUT,PER |  |
| FS-046 | Evacuation routes kept clear of anything likely to unduly restrict, hinder or delay a person; final exits kept clear for 2 m outside the building; exit door hardware correct and unlocked | M | Building Fire Safety Regulation 2008 (Qld) ss 7 and 8 (2 m rule applies only within 2 m of a final exit outside the building; elsewhere the test is whether the thing would be likely to unduly restrict, hinder or delay a person); NCC; OSHA 1910.37 (US exit routes unobstructed — no 2 m figure) | FIRE_WARDEN | Walk-through checklist + photos | BDG,MKY,RUT,PER |  |
| FS-047 | Fire protection contractor licensing/accreditation verified | A | Qld QBCC fire occupational licences; NSW accredited practitioner (fire safety) for AFSS assessments; WA fire-occupation licensing. Exact class names from current regulator lists. | FACILITIES | Licence copies | BDG,MKY,RUT,PER | site fact needed (fire_contractor_licence_classes) |
| | **E. Fire risk management (AU)** | | | | | | |
| FS-048 | Documented fire risk assessment (ignition sources, combustibles, hot surfaces – exhaust/DPF testing, batteries) | A | WHS Act 2011 / WHS Regulation risk management (Qld, NSW); WHS Act 2020 (WA); AS 3745 | SITE_LEAD | Risk assessment record | BDG,MKY,RUT,PER |  |
| FS-049 | Hot work permits issued and closed out (welding, grinding, cutting) | EVENT | AS 1674.1; WHS Regulation | SITE_LEAD | Permit + fire watch sign-off | BDG,MKY,RUT,PER |  |
| FS-050 | Flammable liquids and gas cylinder storage inspection (cabinet labels, segregation, quantities) | M | AS 1940; AS 4332; AS/NZS 1596 | SITE_LEAD | Inspection sheet + photos | BDG,MKY,RUT,PER |  |
| FS-051 | Housekeeping and ignition-source walk (e.g. appliances, oily rags in covered metal containers) | M | WHS Regulation; AS 1940 | FIRE_WARDEN | Checklist + photos | BDG,MKY,RUT,PER |  |
| FS-052 | Lithium-ion/battery charging areas inspected; damaged or swollen batteries removed | M | WHS risk management; manufacturer instructions | SITE_LEAD | Inspection record | BDG,MKY,RUT,PER |  |
| FS-053 | Thermographic survey of switchboards | A | Insurer guidance; AS/NZS 3000 (verify) | ELECTRICIAN | Thermography report | BDG,MKY,RUT,PER |  |
| FS-054 | Full-site fire safety audit (use inspection checklist template) | A | Internal programme; AS 1851; AS 3745 | FIRE_SAFETY_ADVISER | Completed inspection with score and actions | BDG,MKY,RUT,PER |  |
| FS-055 | Warden roster reviewed; Emergency Control Organisation (ECO) skills-retention / refresher training at least every 6 months | 6M | AS 3745-2010 (paywalled; reputable industry summaries treat ECO skills-retention as at least every 6 months, with evacuation exercises at least annually) | CHIEF_WARDEN | Roster; training certificates | BDG,MKY,RUT,PER |  |
| FS-056 | ECO roster/contact list reviewed after staff changes | Q | AS 3745 | CHIEF_WARDEN | Updated roster | BDG,MKY,RUT,PER |  |
| FS-057 | Fire-brigade liaison / pre-incident plan and site plan provided | A | No general statutory duty was confirmed requiring every occupier to lodge a pre-incident plan with the brigade in Qld, NSW or WA. Some AHJs or monitored-alarm contracts request a site plan. | SITE_LEAD | Plan and confirmation | BDG,MKY,RUT,PER | site fact needed (pre_incident_plan_required) |
| FS-058 | Fire safety installations register and schedule updated | A | AS 1851; state requirements | FIRE_SAFETY_ADVISER | Register export | BDG,MKY,RUT,PER |  |
| | **F. El Paso TX and US sites – OSHA / NFPA** | | | | | | |
| FS-059 | Portable extinguishers – monthly visual inspection | M | OSHA 1910.157(e); NFPA 10 | FIRE_WARDEN | Checklist + tag | ELP,DEN,LAX,SFO |  |
| FS-060 | Portable extinguishers – annual maintenance check with tag | A | OSHA 1910.157(e); NFPA 10 | FIRE_CONTRACTOR | Maintenance tag and report | ELP,DEN,LAX,SFO |  |
| FS-061 | Portable extinguishers – 6-year maintenance (stored-pressure dry chemical) and hydrostatic tests | 6Y | NFPA 10; OSHA 1910.157(f) | FIRE_CONTRACTOR | Test record by serial | ELP,DEN,LAX,SFO |  |
| FS-062 | Extinguisher placement and travel-distance review | A | OSHA 1910.157(d); NFPA 10 | PROD_SUPERVISOR | Floor plan markup | ELP |  |
| FS-063 | Employee extinguisher training (on hire and annually) where employees are expected to use extinguishers | A | OSHA 1910.157(g): if extinguishers are provided for employee use, educational program on hire and at least annually; designated fire-fighters also need equipment training on assignment and annually (g)(3)–(4). If a written total-evacuation policy applies and an EAP/FPP meeting 1910.38/39 exists, 1910.157(b) exemptions can remove some distribution, inspection and training duties. | PROD_SUPERVISOR | Training roster | ELP | site fact needed (extinguisher_policy) |
| FS-064 | Emergency Action Plan written, reviewed and communicated | A | OSHA 1910.38 | HSEQ_MANAGER | EAP document, employee acknowledgement | ELP,DEN,LAX,SFO |  |
| FS-065 | Evacuation drill conducted and recorded | A | OSHA 1910.38 does not set a drill frequency. NFPA 101 typically requires at least annual drills in business occupancies (paywalled). The binding frequency is the local fire code / AHJ (El Paso, Denver, Los Angeles, San Francisco). Annual is a reasonable default until the AHJ is confirmed. | PROD_SUPERVISOR | Drill record, times, debrief | ELP,DEN,LAX,SFO | site fact needed (adopted_fire_code_and_drill_rule) |
| FS-066 | Fire Prevention Plan reviewed (hazards, housekeeping, maintenance of heat-producing equipment) | A | OSHA 1910.39 | HSEQ_MANAGER | Plan document | ELP,DEN,LAX,SFO |  |
| FS-067 | Exit routes: clear, unlocked, lit, marked | M | OSHA 1910.37; NFPA 101 | PROD_SUPERVISOR | Checklist + photos | ELP,DEN,LAX,SFO |  |
| FS-068 | Employee alarm system – test every two months if the system is not supervised (rotate actuation devices); supervised systems follow 1910.165(d)(4) and the adopted NFPA 72 schedule, not a default annual OSHA test | 2M | OSHA 1910.165(d)(2) (non-supervised: every two months, different actuation device each time); 1910.165(d)(4) (supervision of supervised circuitry installed after 1 Jan 1981 — does not set an annual test); NFPA 72 if adopted by the AHJ | FACILITIES | Test record | ELP,DEN,LAX,SFO |  |
| FS-069 | Fire detection system – inspection, test and maintenance | A | OSHA 1910.164; NFPA 72 | FIRE_CONTRACTOR | ITM report | ELP,DEN,LAX,SFO |  |
| FS-070 | Fire alarm monitoring – signal transmission test to central station | Q | NFPA 72 (paywalled) and the central-station contract. Quarterly is a common industry interval but was not verified from the current NFPA 72 table. | FIRE_CONTRACTOR | Test record | ELP,DEN,LAX,SFO | site fact needed (alarm_monitoring_interval) |
| FS-071 | Automatic sprinkler system – weekly/monthly gauge, valve and control inspection | M | NFPA 25 (paywalled) is the correct sprinkler ITM standard; OSHA 1910.159 is the OSHA sprinkler section. Weekly vs monthly gauge/valve checks depend on system type (wet/dry) in NFPA 25. Only if a sprinkler system exists. | FACILITIES | Inspection record | ELP | site fact needed (has_sprinklers) |
| FS-072 | Sprinkler – quarterly alarm/waterflow device test | Q | NFPA 25 (quarterly waterflow/alarm-device testing is the standard item; paywalled). Only if installed. | FIRE_CONTRACTOR | Test record | ELP | site fact needed (has_sprinklers) |
| FS-073 | Sprinkler – annual inspection and main drain test | A | NFPA 25 (annual inspection and main-drain test; paywalled). Only if installed. | FIRE_CONTRACTOR | Inspection report | ELP | site fact needed (has_sprinklers) |
| FS-074 | Sprinkler – 5-year internal pipe/ check valve inspection | 5Y | NFPA 25 (5-year internal pipe / check-valve inspection; paywalled). Only if installed. | FIRE_CONTRACTOR | Report | ELP | site fact needed (has_sprinklers) |
| FS-075 | Fire pump – no-flow run test (weekly if diesel, monthly if electric) and annual flow test | W +M,A | NFPA 25 (diesel fire pumps — weekly no-flow run; electric fire pumps — monthly; annual flow test). Official NFPA/AHJ summaries; Standard is paywalled. | FIRE_CONTRACTOR | Run log; flow test report | ELP |  |
| FS-076 | Standpipe and hose systems – inspection and test | A | OSHA 1910.158; hose test/inspection intervals in NFPA 25 (paywalled). Only if installed. | FIRE_CONTRACTOR | Report | ELP | site fact needed (has_standpipe) |
| FS-077 | Private fire hydrants – annual operation and flow check | A | NFPA 25 (annual private-hydrant operation/flow; paywalled). Only if private hydrants exist. | FIRE_CONTRACTOR | Report | ELP | site fact needed (has_private_hydrants) |
| FS-078 | Emergency lighting – monthly 30-second functional test | M | NFPA 101 7.9.3 (monthly 30-second functional test). OSHA 1910.36/.37 require exit-route lighting but not these test intervals. | FACILITIES | Test log | ELP,DEN,LAX,SFO |  |
| FS-079 | Fire doors – annual inspection | A | NFPA 80 | FIRE_CONTRACTOR | Inspection report | ELP,DEN,LAX,SFO |  |
| FS-080 | Emergency/standby generator – weekly inspection, monthly load run | M | NFPA 110 | FACILITIES | Run log | ELP |  |
| FS-081 | Fixed extinguishing systems (paint booth/kitchen hood/clean agent) – semi-annual service | 6M | OSHA 1910.160 (general rule for fixed extinguishing systems). Matching NFPA standard depends on the system: NFPA 17/17A (dry/wet chemical), NFPA 96 (kitchen hood), NFPA 2001 (clean agent). Interval is typically semi-annual for many of these (paywalled). | FIRE_CONTRACTOR | Service tag + report | ELP | site fact needed (fixed_extinguishing_systems) |
| FS-082 | Hot work permit program | EVENT | OSHA 1910.252(a); NFPA 51B | PROD_SUPERVISOR | Permit + fire watch sign-off | ELP |  |
| FS-083 | Flammable liquid storage and handling inspection | M | OSHA 1910.106; NFPA 30 | PROD_SUPERVISOR | Inspection sheet | ELP |  |
| FS-084 | Powered industrial truck battery charging area inspection (fire/ventilation/eyewash) | M | OSHA 1910.178(g) | PROD_SUPERVISOR | Checklist | ELP |  |
| FS-085 | Fire risk assessment / insurer loss-control survey actions reviewed | A | Insurer survey; NFPA 101 | HSEQ_MANAGER | Report, action list | ELP,DEN,LAX,SFO |  |
| FS-086 | Local fire code (AHJ) – El Paso Fire Department inspection, operational permits and certificates current | A | Fire code edition adopted by the City of El Paso and any operational permits the Fire Department requires (typically an IFC-based adoption — confirm the year). | HSEQ_MANAGER | Permit/inspection reports | ELP | site fact needed (adopted_fire_code_and_drill_rule, operational_permits) |
| FS-087 | Office sites: obtain landlord's annual fire/life-safety inspection certificates and run building evacuation drill | A | California offices: California Fire Code and city amendments for Los Angeles and San Francisco (Cal/OSHA is a state plan). Denver: Denver Fire Code (typically based on the IFC). Landlord certificates are a practical control; the legal duty often sits with the building owner in multi-tenant offices. | SITE_LEAD | Landlord certificate copies | DEN,LAX,SFO | site fact needed (adopted_fire_code_and_drill_rule, landlord_fire_certificate) |
| FS-088 | Emergency lighting – annual 90-minute full-duration test | A | NFPA 101 7.9.3 (annual 90-minute full-duration test). Companion to the FS-078 monthly 30-second test. OSHA 1910.36/.37 require exit-route lighting but not these test intervals. | FACILITIES | Test log | ELP,DEN,LAX,SFO |  |


The app must show **site fact needed** tasks with an amber badge and a link to the unanswered SiteSetting keys. Only HSEQ_MANAGER (or a nominated admin) can set or change a site fact, with the source recorded. Do not silently treat an unanswered fact as 'not applicable'.

## 5. Annual schedule and workflow logic

**Annual calendar view.** (a) Year grid: rows = tasks grouped by category, columns = months, cells coloured by status, filter by site/jurisdiction/role/frequency; (b) month/week list; (c) per-site "compliance year" view for the financial year or calendar year (configurable; US OSHA items are calendar-year, AU items default to 1 July–30 June or each statute's own anniversary, e.g. NSW AFSS 12 months from last statement). Sticky 'today' marker. Drag to move a non-statutory due date (statutory due dates are locked and require a reason to change).

**Recurrence generation.** A nightly job (and on-demand "Generate year" button) creates TaskInstances for the next 12 months per site from active templates using: `due = anchor_date + n × interval`. If `additional_intervals` is set, also generate those cadences. If `frequency_from_site_setting` is set, use the SiteSetting value and `frequency_map` (for example `electrical_environment` → 3M / 6M / 5Y; `fire_pump_driver` → weekly diesel or monthly electric plus annual flow; `alarm_supervised` → 2M or follow NFPA 72). Anchor = last completed date for service-based tasks (AS 1851/NFPA items roll from the last service date, not the calendar) or fixed calendar date for statutory items (e.g. OSHA 300A posting window 1 Feb–30 Apr, EPCRA Tier II 1 March, FS-014 after the s 146N gazette is published). Event-driven tasks (EVENT) are created manually or by trigger (e.g. critical defect notice received, hot work permit raised, LOTO retraining trigger, new chemical hazard). Idempotent: never create duplicates for the same template/site/period. Skip generation, or mark Pending configuration, when a required SiteSetting or asset_flag is unanswered or off.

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

Provided as files (also described above): `seed/sites.json`, `seed/fire_tasks.json`, `seed/fire_tasks.csv`, `seed/site_facts.json`. Checklist question seeds are to be extracted from the example report text in `reference/` into `seed/fire_checklist.json`. Site facts William still needs to answer are listed in `SITE_FACTS_NEEDED.md`.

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
 "legal_ref": "Building Fire Safety Regulation 2008 (Qld) s 55A; Queensland Development Code MP6.1 (yearly). Occupier prepares the statement, keeps it with the maintenance record for 2 years, and gives a copy to the Commissioner within 10 business days. Tenant signs if the building is tenanted; owner signs if owner-occupied or there is no occupier.",
 "role": "SITE_LEAD",
 "evidence": "Signed statement PDF; supporting maintenance records",
 "sites": [
  "BDG",
  "MKY"
 ],
 "flag": "site_fact_needed",
 "site_fact_keys": [
  "occupier"
 ]
}
```

## 10. Acceptance criteria

1. Admin can create all 8 sites with jurisdiction tags and asset flags; the library loads from seed with 88 tasks.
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
12. Tasks flagged 'site_fact_needed' show an amber badge and are driven by SiteSetting values, not hard-coded values. Unanswered facts do not count in compliance %. Only HSEQ_MANAGER (or a nominated admin) can set a site fact, with the source recorded.
13. Accessible on mobile (camera upload) and works on current Edge/Chrome/Safari.

## 11. Phased build plan

| Phase | Scope | Exit check |
|---|---|---|
| 0 Setup (1 wk) | Repo, Entra SSO, DB, seed load (including `site_facts.json`), CI | Seed loads 88 tasks, 8 sites and the site-fact catalogue |
| 1 Core (3 wks) | Sites/roles, task library admin, recurrence engine, task list, evidence upload, status/overdue logic | Acceptance 1–5 |
| 2 Actions & inspections (2 wks) | Checklist runner with scoring and photos, action register, repeat findings | Acceptance 6–7 |
| 3 Calendar & dashboards (2 wks) | Year grid, month view, KPIs, site and global dashboards | Acceptance 8 |
| 4 Reports & notifications (2 wks) | Excel/PDF, SharePoint export option, Graph email/Teams | Acceptance 9–10 |
| 5 Hardening (1 wk) | Role tests, audit log, accessibility, load test, UAT with William and one site lead per country | Acceptance 11–13 |
| 6 Go-live | William answers the site facts in `SITE_FACTS_NEEDED.md`; pilot at Mackay (AU) and ELP (US), then roll out | Site facts answered or accepted as N/A |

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

**Legal review applied (Compliance Watch, 6 Dec 2026).** 116 seed rows confirmed; 29 corrections applied in this version (including FS-005 at 2-yearly, FS-014 s 146N, AS 1851 frequencies, removal of AS 2220, OSHA 1910.165 every two months, and the NFPA 101 annual 90-minute lighting test as FS-088). 35 rows are flagged **site fact needed** — listed in `SITE_FACTS_NEEDED.md` and stored as `SiteSetting` keys, not hard-coded values.

**Remaining uncertainty (not flagged verify; do not invent values)**
- AS 2444 exact handle-height limits were not read from the Standard (paywalled); millimetre values must not be hard-coded (FS-027).
- AS 3010 and AS 1735 intervals were not verified from the Standard text (FS-040, FS-041) — monthly / 6-monthly are scheduling placeholders.
- AS/NZS 2293.2 monthly visual and any separate full-duration interval must be taken from the Standard, not invented (FS-042 is the confirmed 6-monthly discharge test).
- AS 3745 ECO skills-retention “at least every 6 months” is from industry summaries, not the Standard text (FS-055).
- Several NFPA 25 / 72 intervals are from official or AHJ summaries because the Standards are paywalled.
- WA has no direct statutory equivalent of the Qld occupier statement or NSW AFSS (FS-022); flag any residual legal-review item with the adviser rather than inventing a WA annual statement.
- Site/AHJ facts still needed: Fire Safety Adviser applicability, occupier identity, installed systems, El Paso / Denver / LA / SF adopted fire-code editions, drill rules, and extinguisher-use policy — see `SITE_FACTS_NEEDED.md`.
