# Annual HSE Compliance Tool – Build Specification

*Prepared for Aletek (William Rieck, Global HSEQ Manager) to hand to Claude Code. Draft v0.1, 6 Dec 2026. Legal references are not yet verified by a compliance specialist; items marked ⚠ **verify** must be confirmed. Aletek makes thermal blankets, exhausts, DPFs and sound suppression for mining. Document-system context: AIMS (numbers like ALK-SOP-046, ELP-USA-ALK-SOP-045) – link tasks to AIMS document numbers via an optional `aims_doc_ref` field on TaskTemplate.*

Reference example for this spec: `reference/EXAMPLE_HSE_AUDIT_Mackay_text.txt`.

## 1. Purpose and users

**Purpose.** A multi-site web application that turns Aletek's annual hse compliance obligations into a scheduled, evidenced, auditable programme: every obligation is generated as dated tasks per site, assigned to a role, closed with evidence, and rolled up into dashboards and exportable reports. It also runs the point-in-time inspection/audit checklist shown in the example report (Mackay 'HSE Compliance Audit 2026' (16 Apr 2026, score 145/145 = 100%, 18 actions)) and feeds findings into one action register.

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
- **TaskTemplate** (the library): id (`HS-001`), category, title, frequency_code, interval (months or days), legal_ref, role_code, evidence_required (text + min_files), sites[], asset_condition, verify_flag, verify_note, active, version, last_reviewed_on, reviewed_by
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

**Inspection checklist sections** (seed from the example report; the full question text is in `reference/` – extract it into `seed/hse_checklist.json`):

- 1.0 Safety inspection (previous inspection reviewed, no outstanding actions)
- 1.1 Site signage
- 1.2 Safety management plan
- Traffic management plan
- Environment management plan, policies and procedures
- Emergency management
- 2.0 Fire prevention (11 q)
- 3.0 General lighting (4)
- 4.0 Building safety (12)
- 5.0 Work areas (6)
- 6.0 Storage design and use (4)
- 7.0 Rubbish removal (3)
- 8.0 Machinery and equipment (23)
- 9.0 Electrical safety (11)
- 10.0 Chemical safety (11)
- 11.0 Ladders (5)
- 12.0 First aid facilities (8)
- 13.0 Office hazards (8)
- 14.0 Delivery / company vehicle condition (8)

**Scoring rule (from the example):** score = Yes ÷ (Yes + No); N/A excluded; a section with 0 answered shows N/A not 0%. Show percentage per section and overall. Flagged items = questions answered with a failing answer. **Improvement over example:** any question answered "Yes" that also has an action raised must be marked "Yes with action" and shown in a separate count, because the example reports 100% scores while listing multiple actions.

## 4. Compliance task library

**93 tasks.** Seed files: `seed/hse_tasks.json` and `seed/hse_tasks.csv` (identical content to the table below). Frequency codes are in section 3. Sites use the Site IDs above. ⚠ = **verify** – the reference, clause, interval or applicability must be confirmed by the compliance specialist before the task is shown as 'verified' in production. Items without a clause number deliberately cite only the Act/standard name.

| ID | Task | Freq | Legal / standard ref | Role | Evidence | Sites | Verify |
|---|---|---|---|---|---|---|---|
| | **01 Safety inspection & actions** | | | | | | |
| HS-001 | Monthly site safety inspection completed using checklist | M | WHS Act 2011 (Qld/NSW) / WHS Act 2020 (WA) primary duty; OSHA General Duty Clause | SITE_LEAD | Completed inspection with score and photos | BDG,MKY,RUT,PER,ELP |  |
| HS-002 | Previous inspection reviewed and outstanding actions closed or re-planned | M | ISO 45001 clause 10.2 (verify numbering); company AIMS | SITE_LEAD | Action register status | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-003 | Full annual HSE compliance audit (all 14 sections) | A | Company programme; ISO 19011 (independence) | INTERNAL_AUDITOR | Audit report with score and actions | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-004 | Repeat-finding review: items open or recurring from last audit escalated | A | Company programme | HSEQ_MANAGER | Repeat finding report | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| | **02 Site signage** | | | | | | |
| HS-005 | Signage: visitor directions, no-entry, high-risk area (forklift, mobile plant, cranes), mandatory PPE, entry warnings | Q | WHS Regulation; AS 1319; OSHA 1910.145 | SITE_LEAD | Photos | BDG,MKY,RUT,PER,ELP | ⚠ Confirm OSHA 1910.145 applicability |
| HS-006 | Visitor induction and sign-in process; PPE available for visitors | Q | WHS Act duty to non-workers; OSHA General Duty | SITE_LEAD | Visitor register; PPE stock check | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| | **03 Safety management system** | | | | | | |
| HS-007 | Safety & Health Policy reviewed, signed and displayed | A | WHS Act 2011/2020; ISO 45001 clause 5.2 | HSEQ_MANAGER | Signed policy, photo of display | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-008 | Safety management plan / SMS management review | A | ISO 45001 clause 9.3 | HSEQ_MANAGER | Management review minutes | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-009 | Document control: current versions in use (AIMS) | Q | ISO 45001 clause 7.5 | DOC_CONTROLLER | Document register extract | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-010 | Safe work procedures / SWMS / JSA reviewed for high-risk tasks | A | WHS Regulation (SWMS for high-risk construction work only – verify scope); OSHA 1910.132 (hazard assessment) | SITE_LEAD | Reviewed procedures | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO | ⚠ Confirm whether SWMS legally applies (construction work only) |
| HS-011 | Incident and hazard reporting process tested; open reports reviewed | M | WHS Act; ISO 45001 | SITE_LEAD | Incident register extract | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-012 | Workers' compensation insurance certificate current | A | Qld WorkCover; NSW icare; WA WorkCover; Texas (verify) | FINANCE | Certificate copy | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO | ⚠ Texas allows private employers to opt out of workers' compensation – confirm Aletek ELP status |
| HS-013 | Toolbox / pre-start meetings held and recorded | W | WHS Act consultation duty | SITE_LEAD | Toolbox register | BDG,MKY,RUT,PER,ELP |  |
| HS-014 | Health and safety committee / representatives – meeting and consultation | Q | WHS Act Part 5 (Qld/NSW/WA); OSHA (no federal HSC mandate) | HSEQ_MANAGER | Minutes | BDG,MKY,RUT,PER | ⚠ Confirm meeting frequency requirement |
| HS-015 | Legal and other requirements register reviewed | A | ISO 45001 clause 6.1.3; ISO 14001 clause 6.1.3 | COMPLIANCE_WATCH | Updated legal register | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-016 | Risk register reviewed (including psychosocial hazards) | A | WHS Regulation risk management; psychosocial hazards code (state) | HSEQ_MANAGER | Reviewed register | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO | ⚠ Confirm psychosocial regulatory references per state |
| HS-017 | Contractor prequalification and induction currency | A | WHS Act s 20 (PCBU duties – verify) | SITE_LEAD | Contractor register | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-018 | Training matrix and competency/licence expiry review (including high-risk work licences) | Q | WHS Regulation Ch 4 (licensing); OSHA 1910.30 | SITE_LEAD | Matrix export | BDG,MKY,RUT,PER,ELP |  |
| HS-019 | Internal audit of management system (independent of authors) | A | ISO 19011; ISO 45001 clause 9.2 | INTERNAL_AUDITOR | Audit report | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-020 | Notifiable incident notification to regulator (event) | EVENT | WHS Act 2011 s 38 (Qld/NSW) / WA equivalent; OSHA 1904.39 (8 hr fatality; 24 hr in-patient hospitalisation/ amputation/ eye loss) | HSEQ_MANAGER | Notification record + reference number | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO | ⚠ Confirm AU section numbers; WA citation |
| | **04 Traffic management** | | | | | | |
| HS-021 | Traffic management plan reviewed (vehicle/pedestrian segregation, speed, visitor/driver awareness) | A | WHS Regulation plant/traffic duties; OSHA 1910.176; 1910.178 | SITE_LEAD | Plan, site layout markup | BDG,MKY,RUT,PER,ELP | ⚠ Example audit references a 'Qld Gov risk assessment audit' – confirm what this refers to |
| HS-022 | Traffic management signs and markings inspected | Q | AS 1742 (verify applicability on private sites) | SITE_LEAD | Photos | BDG,MKY,RUT,PER,ELP |  |
| | **05 Environment** | | | | | | |
| HS-023 | Environmental Management Plan and Environmental Policy reviewed | A | Environmental Protection Act 1994 (Qld); POEO Act 1997 (NSW); Environmental Protection Act 1986 (WA); ISO 14001 | HSEQ_MANAGER | EMP, policy | BDG,MKY,RUT,PER | ⚠ Confirm statutory plan requirements by site |
| HS-024 | Environmental aspects and impacts register reviewed | A | ISO 14001 clause 6.1.2 | HSEQ_MANAGER | Register | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-025 | Waste management and recycling procedures checked (battery, oily waste, packaging) | Q | Waste Reduction and Recycling Act 2011 (Qld); state waste laws; RCRA (US) | SITE_LEAD | Waste dockets | BDG,MKY,RUT,PER,ELP | ⚠ Confirm state waste references; RCRA generator status at ELP |
| HS-026 | Stormwater / water discharge inspection | Q | State environment regulations; Clean Water Act – TPDES multi-sector permit (verify) | SITE_LEAD | Inspection record | BDG,MKY,RUT,PER,ELP | ⚠ Confirm permit type at ELP |
| HS-027 | Air emissions and fume management monitoring (welding, coating, testing) | A | State environment regulations; OSHA 1910.1000 (exposure); Clean Air Act (verify) | HSEQ_MANAGER | Monitoring report | BDG,MKY,RUT,PER,ELP | ⚠ Confirm environmental permit conditions |
| HS-028 | National Pollutant Inventory (NPI) reporting if thresholds exceeded | A | NPI National Environment Protection Measure (due 30 Sep) | HSEQ_MANAGER | Submission | BDG,MKY,RUT,PER | ⚠ Confirm thresholds and due date |
| HS-029 | NGER Act reporting if thresholds exceeded | A | National Greenhouse and Energy Reporting Act 2007 (due 31 Oct) | HSEQ_MANAGER | Submission | BDG,MKY,RUT,PER | ⚠ Confirm threshold applicability to Aletek |
| HS-030 | EPCRA Tier II chemical inventory submission (US) | A | EPCRA s 312 (due 1 March) | HSEQ_MANAGER | Submission | ELP | ⚠ Confirm thresholds and Texas portal |
| HS-031 | EPA TRI Form R if thresholds exceeded (US) | A | EPCRA s 313 (due 1 July) | HSEQ_MANAGER | Submission | ELP | ⚠ Confirm applicability (NAICS/ thresholds) |
| HS-032 | Environment protection licence annual return, where a licence is held | A | POEO Act 1997 (NSW); EP Act (Qld/WA) | HSEQ_MANAGER | Annual return | BDG,MKY,RUT,PER | ⚠ Confirm which Aletek sites hold licences |
| | **06 Emergency management (fire is in the Fire tool)** | | | | | | |
| HS-033 | Emergency contact list current and displayed | Q | WHS Regulation – emergency plans (clause 43 in model regs; verify per state); OSHA 1910.38 | SITE_LEAD | Photo of list | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO | ⚠ Confirm clause per state |
| HS-034 | Emergency Management Plan reviewed and tested (drill) | A | WHS Regulation emergency plans; OSHA 1910.38 | SITE_LEAD | Plan; drill record | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-035 | Emergency wardens appointed and trained | A | AS 3745; OSHA 1910.38 | CHIEF_WARDEN | Roster; certificates | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-036 | Fire safety compliance status reviewed (link to Fire tool) | M | Company programme | HSEQ_MANAGER | Dashboard snapshot | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| | **07 Lighting & building** | | | | | | |
| HS-037 | Lighting survey / adequacy check, fittings clean, glare controlled | A | AS/NZS 1680 series; OSHA 1910 (general); WHS Regulation lighting | SITE_LEAD | Lux readings | BDG,MKY,RUT,PER,ELP | ⚠ Confirm US lighting reference |
| HS-038 | Building safety inspection: floors, walkways, stairs, railings, footpaths, loading area, external areas | M | WHS Regulation workplaces; OSHA 1910.22, 1910.28 | SITE_LEAD | Checklist + photos | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO | ⚠ Confirm fall-protection citation |
| HS-039 | Asbestos register and management plan reviewed (buildings built pre-2004 / applicable) | A | WHS Regulation Ch 8 (register/plan; review every 5 years) | SITE_LEAD | Register | BDG,MKY,RUT,PER | ⚠ Confirm review interval and applicability per building |
| | **08 Work areas, storage, rubbish** | | | | | | |
| HS-040 | Work area housekeeping, damaged hand/power tools removed, work heights, sharp edges | M | WHS Regulation; OSHA 1910.22 | SITE_LEAD | Checklist | BDG,MKY,RUT,PER,ELP |  |
| HS-041 | Storage racking inspection and rated load signage | A | AS 4084; WHS Regulation; OSHA 1910.176 | SITE_LEAD | Racking inspection report | BDG,MKY,RUT,PER,ELP | ⚠ Confirm interval; US has no specific OSHA racking standard (ANSI MH16.1) |
| HS-042 | Bins, rubbish and oily rags/combustibles in covered metal containers | M | AS 1940; OSHA 1910.106 | SITE_LEAD | Checklist | BDG,MKY,RUT,PER,ELP |  |
| | **09 Machinery & equipment** | | | | | | |
| HS-043 | Pre-start inspections for machinery/plant completed | D | WHS Regulation plant duties; OSHA 1910.212 | OPERATOR | Pre-start sheet | BDG,MKY,RUT,PER,ELP |  |
| HS-044 | Machine guarding inspection (guards, e-stops, start/stop within reach) | M | AS 4024.1 series; OSHA 1910.212 | SITE_LEAD | Checklist + photos | BDG,MKY,RUT,PER,ELP |  |
| HS-045 | Plant register and annual inspections where required | A | WHS Regulation Ch 5 (plant); OSHA 1910.212 | SITE_LEAD | Plant register extract | BDG,MKY,RUT,PER,ELP | ⚠ Confirm plant requiring registration/design registration by state |
| HS-046 | Lockout / isolation procedures implemented and followed | A | WHS Regulation; AS 4024.1; OSHA 1910.147(c)(6) annual periodic inspection | HSEQ_MANAGER | Periodic inspection certificate | BDG,MKY,RUT,PER,ELP |  |
| HS-047 | Lockout/tagout training for authorised and affected employees | A | OSHA 1910.147(c)(7) | PROD_SUPERVISOR | Training roster | ELP | ⚠ Confirm retraining triggers |
| HS-048 | Lifting equipment and attachments inspected, tagged (colour code), certified | 6M | AS 4991; AS 1418 series; AS 3775; OSHA 1910.184 | SITE_LEAD | Inspection tags and log | BDG,MKY,RUT,PER,ELP | ⚠ Confirm interval (6M in-service inspection) and standards |
| HS-049 | Overhead crane/hoist inspection (frequent and periodic) | A | AS 2550.1; OSHA 1910.179(j) | COMPETENT_PERSON | Inspection report | BDG,MKY,RUT,PER,ELP | ⚠ Confirm AU interval |
| HS-050 | Forklift daily pre-start and in-service inspection | D | AS 2359 series; OSHA 1910.178(q) | OPERATOR | Pre-start log | BDG,MKY,RUT,PER,ELP |  |
| HS-051 | Forklift operator licence (AU) / operator evaluation every 3 years (US) | 3Y | WHS Regulation licensing; OSHA 1910.178(l)(4) | PROD_SUPERVISOR | Licence copy / evaluation record | BDG,MKY,RUT,PER,ELP |  |
| HS-052 | Pressure equipment and compressed air receivers inspected | A | AS/NZS 3788; AS 4343; WHS Regulation Ch 5 Part 5.3 | SITE_LEAD | Inspection certificate | BDG,MKY,RUT,PER,ELP | ⚠ Confirm applicability and interval |
| HS-053 | Operator training and induction recorded for each machine | A | WHS Regulation information/training; OSHA 1910.30 | SITE_LEAD | Training records | BDG,MKY,RUT,PER,ELP |  |
| HS-054 | Gas cylinders secured and stored; airline isolation and hose-whip controls | M | AS 4332; WHS Regulation; OSHA 1910.101 | SITE_LEAD | Checklist | BDG,MKY,RUT,PER,ELP |  |
| HS-055 | Mechanical aids (trolleys) condition; unsafe items tagged out of service | M | WHS Regulation | SITE_LEAD | Out-of-service tag log | BDG,MKY,RUT,PER,ELP |  |
| HS-056 | Machine noise controls and hearing protection zones | A | WHS Regulation noise (Part 4.1); OSHA 1910.95 | HSEQ_MANAGER | Noise survey | BDG,MKY,RUT,PER,ELP | ⚠ Confirm exposure standard values |
| | **10 Electrical safety** | | | | | | |
| HS-057 | Portable electrical equipment test and tag | 6M | AS/NZS 3760; AS/NZS 3012 (construction); Electrical Safety Regulation | ELECTRICIAN | Test register | BDG,MKY,RUT,PER | ⚠ Confirm interval by environment (3/6/12 months) per state |
| HS-058 | RCD (safety switch) testing – fixed (annual) and portable (push-button routine) | A | AS/NZS 3017; WHS/Electrical Safety Regulation | ELECTRICIAN | Test record | BDG,MKY,RUT,PER | ⚠ Confirm intervals per state |
| HS-059 | Electrical safety program: switchboards, leads, double adaptors, damaged plugs | M | OSHA 1910.303–.305; NFPA 70E | SITE_LEAD | Checklist + photos | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO | ⚠ Confirm sub-parts |
| HS-060 | Emergency shutdown procedure and isolation knowledge | A | WHS Regulation; OSHA 1910.333 | SITE_LEAD | Procedure; drill note | BDG,MKY,RUT,PER,ELP |  |
| HS-061 | Arc flash / electrical safety program review | 5Y | NFPA 70E (arc flash assessment) – verify | ELECTRICIAN | Study | ELP | ⚠ Confirm requirement and interval |
| | **11 Chemical safety** | | | | | | |
| HS-062 | Hazardous chemicals register complete and current | A | WHS Regulation Ch 7 (register); OSHA 1910.1200 | HSEQ_MANAGER | Register | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO | ⚠ Confirm clause numbers |
| HS-063 | Safety Data Sheets available for every chemical; SDS reviewed within 5 years | A | WHS Regulation Ch 7; OSHA 1910.1200(g) | SITE_LEAD | SDS index | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO | ⚠ Confirm 5-year review requirement |
| HS-064 | Chemical labelling, decanting and container checks | M | WHS Regulation Ch 7; OSHA 1910.1200(f) | SITE_LEAD | Checklist + photos | BDG,MKY,RUT,PER,ELP |  |
| HS-065 | Chemical storage conditions (segregation, cabinet signage, quantities and manifest thresholds) | M | AS 1940; AS 3780; WHS Regulation Ch 7 manifest quantities; OSHA 1910.106 | SITE_LEAD | Inspection sheet | BDG,MKY,RUT,PER,ELP | ⚠ Confirm manifest quantities |
| HS-066 | Risk assessments for hazardous chemicals / air monitoring and health monitoring where required | A | WHS Regulation Ch 7; OSHA 1910.1000, 1910.134 | HSEQ_MANAGER | Assessment, monitoring results | BDG,MKY,RUT,PER,ELP |  |
| HS-067 | HazCom training for workers (US) / chemical training (AU) | A | OSHA 1910.1200(h); WHS Regulation training | SITE_LEAD | Training roster | BDG,MKY,RUT,PER,ELP | ⚠ Confirm retraining frequency |
| HS-068 | Spill kits, disposal of unused substances, eyewash and safety showers accessible | M | AS 4775 / ANSI Z358.1; OSHA 1910.151(c) | SITE_LEAD | Checklist | BDG,MKY,RUT,PER,ELP |  |
| HS-069 | Eyewash/shower weekly activation and annual full test | W | ANSI Z358.1; AS 4775 | SITE_LEAD | Activation log | BDG,MKY,RUT,PER,ELP | ⚠ Confirm AU weekly requirement |
| HS-070 | Ceramic fibre / insulation dust controls assessed (thermal blankets) | A | WHS Regulation Ch 7; OSHA 1910.1000 | HSEQ_MANAGER | Assessment, monitoring | BDG,MKY,RUT,PER,ELP | ⚠ Confirm materials used and specific standards |
| | **12 Ladders & working at height** | | | | | | |
| HS-071 | Ladder inspection – pre-use and documented periodic check (industrial rated, non-conductive where needed) | Q | AS/NZS 1892; OSHA 1910.23 | SITE_LEAD | Inspection log | BDG,MKY,RUT,PER,ELP |  |
| HS-072 | Working at height controls and harness/lanyard inspection | 6M | AS/NZS 1891.4; WHS Regulation Ch 4 Part 4.4; OSHA 1910.28 | SITE_LEAD | Inspection tags | BDG,MKY,RUT,PER,ELP | ⚠ Confirm interval |
| | **13 First aid** | | | | | | |
| HS-073 | First aid kits checked and stocked | M | First Aid Code of Practice 2021 (Qld, NSW, WA – verify); OSHA 1910.151 | FIRST_AID_OFFICER | Checklist | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO | ⚠ Confirm state codes |
| HS-074 | First aider training current (CPR annual; first aid certificate every 3 years) and details displayed | A | First Aid Code of Practice; HLTAID009/HLTAID011; OSHA 1910.151 | FIRST_AID_OFFICER | Certificates | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO | ⚠ Confirm refresh intervals |
| HS-075 | First aid needs assessment reviewed | A | WHS Regulation first aid | HSEQ_MANAGER | Assessment | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO | ⚠ Confirm clause |
| HS-076 | AED check (where provided) | M | Manufacturer; Code of Practice | FIRST_AID_OFFICER | Check log | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-077 | Bloodborne pathogens exposure control plan reviewed and training (US) | A | OSHA 1910.1030 | HSEQ_MANAGER | Plan; training roster | ELP | ⚠ Confirm applicability |
| | **14 Office hazards** | | | | | | |
| HS-078 | Workstation ergonomic assessments | A | WHS Regulation manual tasks; OSHA General Duty | SITE_LEAD | Assessments | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-079 | Office hazards walk (floor coverings, cords, storage, seating) | Q | WHS Regulation; OSHA 1910.22 | SITE_LEAD | Checklist | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| HS-080 | Remote/mobile worker check-in and home-office assessment | A | WHS Act; psychosocial codes | HSEQ_MANAGER | Records | BDG,MKY,RUT,PER,ELP,DEN,LAX,SFO |  |
| | **15 Vehicles** | | | | | | |
| HS-081 | Delivery / company vehicle pre-trip inspection and condition check | M | Road safety rules by state; WHS Act; FMCSA (US – verify) | SITE_LEAD | Vehicle inspection | BDG,MKY,RUT,PER,ELP | ⚠ Confirm FMCSA applicability |
| HS-082 | Vehicle registration, service and licence checks | A | State transport law | SITE_LEAD | Register | BDG,MKY,RUT,PER,ELP |  |
| | **16 US injury and illness recordkeeping** | | | | | | |
| HS-083 | OSHA 300 log maintained | M | OSHA 1904.29 | HSEQ_MANAGER | Log | ELP |  |
| HS-084 | OSHA 300A annual summary reviewed, certified by authorised company executive/officer, and posted 1 Feb–30 Apr | A | OSHA 1904.32; 1904.35 | HSEQ_MANAGER | Signed 300A, photo of posting | ELP | ⚠ Confirm certifier (William provisional pending COO review) |
| HS-085 | Electronic submission of 300A (and 300/301 if size threshold met) by 2 March | A | OSHA 1904.41 | HSEQ_MANAGER | ITA confirmation | ELP | ⚠ Confirm establishment size/ NAICS |
| HS-086 | Retain records five years | A | OSHA 1904.33 | HSEQ_MANAGER | Retention index | ELP |  |
| HS-087 | OSHA/ workplace posters displayed | A | OSHA 29 CFR 1903.2 | SITE_LEAD | Photo | ELP,DEN,LAX,SFO | ⚠ Confirm posters needed in CA/CO offices |
| | **17 Respiratory, noise, health** | | | | | | |
| HS-088 | Respiratory protection program: medical evaluation, fit test, program review | A | OSHA 1910.134; AS/NZS 1715/1716 | HSEQ_MANAGER | Fit test records | BDG,MKY,RUT,PER,ELP | ⚠ Confirm AU fit-test interval |
| HS-089 | Hearing conservation: audiometric testing for exposed workers | A | OSHA 1910.95(g); WHS Regulation noise | HSEQ_MANAGER | Audiogram records | BDG,MKY,RUT,PER,ELP | ⚠ Confirm AU audiometric testing requirements |
| HS-090 | Health monitoring for workers exposed to chemicals/noise | A | WHS Regulation health monitoring | HSEQ_MANAGER | Monitoring reports | BDG,MKY,RUT,PER |  |
| HS-091 | PPE hazard assessment certified and reviewed | A | OSHA 1910.132(d) | HSEQ_MANAGER | Certification | ELP |  |
| | **18 Confined space & hot work** | | | | | | |
| HS-092 | Confined space register, entry permit system, annual permit program review | A | WHS Regulation Ch 4 Part 4.3; AS 2865; OSHA 1910.146(d)(14) | HSEQ_MANAGER | Register; review record | BDG,MKY,RUT,PER,ELP |  |
| HS-093 | Hot work permit review | EVENT | AS 1674.1; OSHA 1910.252 | SITE_LEAD | Permits | BDG,MKY,RUT,PER,ELP |  |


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
- HSE: audit score by section; chemical register currency; training/licence expiry; OSHA 300A status; incident notifications; electrical test/tag due.
- Traffic lights: green ≥ 95%, amber 85–94%, red < 85% (configurable). Include a "Verify" count so William sees unverified legal references.

## 7. Reporting, export and notifications

- **Excel export** (xlsx, one workbook): Task library, Task instances (filtered), Action register, Annual schedule grid, Evidence index. Use a server library (e.g. ExcelJS) – no manual copy.
- **PDF report** per site/period/audit in the layout of the example: title block (audit title, document no., site, conducted on, prepared by, personnel, score, flagged items, actions), actions summary, then sections with answers and photos, sign-off. Document numbering `HSE-<SITE>-<YYYY>-<nnn>` (confirm convention against AIMS).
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
- Seed: load `seed/sites.json` and `seed/hse_tasks.json` on first run; the library must be editable in an admin screen with versioning.

## 9. Seed data

Provided as files (also described above): `seed/sites.json`, `seed/hse_tasks.json`, `seed/hse_tasks.csv`. Checklist question seeds are to be extracted from the example report text in `reference/` into `seed/hse_checklist.json`.

Sites seed (JSON):
```json
[{"id": "BDG", "name": "Bundaberg (Head Office)", "country": "AU", "jurisdiction": "QLD"}, {"id": "MKY", "name": "Mackay", "country": "AU", "jurisdiction": "QLD"}, {"id": "RUT", "name": "Rutherford", "country": "AU", "jurisdiction": "NSW"}, {"id": "PER", "name": "Perth", "country": "AU", "jurisdiction": "WA"}, {"id": "ELP", "name": "El Paso", "country": "US", "jurisdiction": "TX_US_FED"}, {"id": "DEN", "name": "Denver", "country": "US", "jurisdiction": "US_FED"}, {"id": "LAX", "name": "Los Angeles", "country": "US", "jurisdiction": "US_FED"}, {"id": "SFO", "name": "San Francisco", "country": "US", "jurisdiction": "US_FED"}]
```
First task seed entry (shape):
```json
{
 "id": "HS-001",
 "category": "01 Safety inspection & actions",
 "title": "Monthly site safety inspection completed using checklist",
 "frequency": "M",
 "legal_ref": "WHS Act 2011 (Qld/NSW) / WHS Act 2020 (WA) primary duty; OSHA General Duty Clause",
 "role": "SITE_LEAD",
 "evidence": "Completed inspection with score and photos",
 "sites": [
  "BDG",
  "MKY",
  "RUT",
  "PER",
  "ELP"
 ],
 "verify": false
}
```

## 10. Acceptance criteria

1. Admin can create all 8 sites with jurisdiction tags and asset flags; the library loads from seed with 93 tasks.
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
| 0 Setup (1 wk) | Repo, Entra SSO, DB, seed load, CI | Seed loads 93 tasks and 8 sites |
| 1 Core (3 wks) | Sites/roles, task library admin, recurrence engine, task list, evidence upload, status/overdue logic | Acceptance 1–5 |
| 2 Actions & inspections (2 wks) | Checklist runner with scoring and photos, action register, repeat findings | Acceptance 6–7 |
| 3 Calendar & dashboards (2 wks) | Year grid, month view, KPIs, site and global dashboards | Acceptance 8 |
| 4 Reports & notifications (2 wks) | Excel/PDF, SharePoint export option, Graph email/Teams | Acceptance 9–10 |
| 5 Hardening (1 wk) | Role tests, audit log, accessibility, load test, UAT with William and one site lead per country | Acceptance 11–13 |
| 6 Go-live | Compliance specialist clears 'verify' items; pilot at Mackay (AU) and ELP (US), then roll out | All verify items resolved or accepted |

## 12. Gaps vs example

**What the example is.** The attached document is a completed one-off *Safety Health Environment Compliance Inspection 2026* for Mackay (16 Apr 2026, 145/145 = 100%, 18 actions, 42 pages): 14 numbered sections (safety inspection, signage, safety management plan, traffic management, environment management, emergency management, fire prevention, lighting, building safety, work areas, storage, rubbish, machinery/equipment, electrical, chemicals, ladders, first aid, office hazards, vehicles) answered Yes/No/N-A with photos and actions. It is a workplace-inspection record, Qld-flavoured, not a scheduling tool.

**What the example lacks that this spec adds**
1. No schedule, recurrence or overdue tracking – annual obligations (RCD testing, SDS review, 300A, NPI/NGER, audiometry) are only 'checked' once.
2. Single site, single jurisdiction – spec adds NSW, WA, Texas/US federal OSHA and offices with jurisdiction tags.
3. No legal or standard references per question.
4. Score masking: the example scores 100% yet lists 18 actions, including High priority ones (damaged forklift charging lead; no out-of-service tags). Spec adds 'Yes with action' counting and open-action weighting.
5. Repeat findings are visible only in free text ('from last year's audit', 'still not discarded from 12 months ago'); spec adds repeat-finding detection and escalation.
6. Actions: all but two 'Low' priority, no root cause or verification; spec adds SLA by priority and independent verification.
7. US recordkeeping (OSHA 300/300A/301, 1904.39 notifications), HazCom, LOTO, respiratory, hearing conservation, and environmental (EPCRA, NPI, NGER) are absent.
8. Missing topics added: psychosocial hazards, contractor management, confined space, working at height, health monitoring, legal register, management review, internal audit, ceramic-fibre/insulation dust (thermal blankets).
9. No asset-level records (plant register, lifting gear, pressure equipment).
10. Several questions answered 'N/A' (risk assessments for hazardous substances N/A while a hazardous substance register 'to be developed') – spec adds consistency checks (e.g. cannot mark chemical risk assessment N/A when chemicals are listed).
11. No dashboards, export, notifications, audit log or role-based access.

**Legal uncertainty (all marked ⚠ verify in the library)**
- Clause/section numbers across Qld, NSW and WA WHS Regulations (hazardous chemicals, plant, noise, emergency plans, licensing) – WA uses WHS Act 2020 / WHS Regulations 2022; confirm mapping.
- SDS 5-year review, asbestos register review (5 years), first aid code references and refresh intervals, test-and-tag intervals by environment, RCD test intervals, lifting gear and pressure equipment intervals.
- Workers' compensation: Texas private employers can opt out – confirm ELP status.
- OSHA 1904 establishment-size and industry thresholds for electronic submission; the 300A certifier (William provisionally, pending COO review).
- Environmental thresholds and permits: NPI, NGER, EPCRA Tier II, TRI, TPDES stormwater, RCRA generator status.
- Psychosocial hazard regulation by state; FMCSA applicability to company vehicles.
- Whether SWMS apply (construction work only) vs JSA/SOP for manufacturing.
- Denver/LA/SF office obligations (California is Cal/OSHA state plan).
