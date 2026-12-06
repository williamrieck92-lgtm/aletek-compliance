# Site facts needed from William

Compliance Watch (6 Dec 2026, Australia/Brisbane) confirmed 116 seed rows and corrected 29. **35 rows** still need a site-specific fact before the app can treat them as applicable or configured. These are not hard-coded legal values — they are per-site `SiteSetting` entries (see the data model in the specs).

Please answer each question for the site it sits under. One answer can cover several task IDs. Unanswered facts show as an amber **Site fact needed** badge and those tasks stay in 'Pending configuration' (excluded from on-time compliance %) until you answer or mark the task not applicable.

**35 task IDs** across **32 questions** (some questions serve more than one task; some apply to more than one site).

## Company-level (answer once)

- **nger_thresholds_met** — Does Aletek meet NGER Act thresholds (corporate 50 kt CO2-e or 200 TJ; facility 25 kt or 100 TJ)? Confirm energy use rather than assume.
  - Tasks: HS-029
  - Due 31 October. Aletek is unlikely to meet the thresholds.
  - Suggested answers: Below thresholds; Facility threshold met; Corporate threshold met; Not yet checked
  - Also tagged to sites: BDG, MKY, RUT, PER

- **osha_300a_certifier** — Who will certify the OSHA 300A as a 1904.32(b)(4) company executive? (Allowed: a corporate officer, the highest-ranking official at the El Paso establishment, or that official's immediate supervisor. Global HSEQ Manager does not automatically qualify. The COO would usually qualify as an officer.)
  - Tasks: HS-084
  - Post 1 February–30 April. 1904.35 is employee involvement, not the certifier rule. William's HSEQ role is not enough by itself.
  - Suggested answers: COO (name); Highest-ranking official at ELP (name); That official's immediate supervisor (name); Other officer (name)
  - Also tagged to sites: ELP

## Bundaberg (BDG) — Queensland head office

- **occupier** — Who is the legal occupier for the annual occupier's statement — Aletek or the landlord/owner? (If tenanted, the tenant signs; if owner-occupied or there is no occupier, the owner signs.)
  - Tasks: FS-001
  - BFSR 2008 s 55A; QDC MP6.1 (yearly). Duty applies to the occupier of a building with prescribed fire safety installations.
  - Suggested answers: Aletek (tenant); Landlord/owner; Other (name)

- **building_class** — What is the NCC building class for each building on the site?
  - Tasks: FS-007
  - Needed to decide whether the site is a high occupancy building (s 34).

- **normal_headcount** — How many workers are normally employed at this workplace?
  - Tasks: FS-007
  - A Fire Safety Adviser is required only for a high occupancy building: Class 2, 3, 5, 6, 7b, 8, 9a or 9b workplace with 30 or more workers normally employed (BFSR s 34; QFD information sheet). One adviser may cover more than one building (s 34(2)). Qualification must have been issued within the last 3 years.

- **has_accommodation_sou** — Are there any Class 2/3 sole-occupancy units or other accommodation units on the site?
  - Tasks: FS-016
  - Smoke-alarm duties in BFSR Part 5A and ss 47–48 apply to domestic dwellings and accommodation units, not typical industrial/office workplaces. Expected to be No.
  - Suggested answers: No; Yes

- **fire_contractor_licence_classes** — Which fire-protection contractor licence / accreditation classes does Aletek actually use at this site (Qld QBCC fire occupational licences; NSW accredited practitioner (fire safety) for AFSS assessments; WA fire-occupation licensing)?
  - Tasks: FS-047
  - Exact class names should be taken from the current regulator lists.

- **pre_incident_plan_required** — Does the local fire service require a pre-incident plan or site plan, or is it only recommended (or required only under a monitored-alarm contract)?
  - Tasks: FS-057
  - No general statutory duty was confirmed requiring every occupier to lodge a pre-incident plan in Qld, NSW or WA.
  - Suggested answers: Required by AHJ; Required by monitoring contract; Recommended only; Not required; Unknown

- **workers_comp_status** — Is the El Paso establishment a Texas workers' compensation subscriber? If yes, attach the broker certificate. (AU sites: keep the relevant WorkCover/icare certificate current.)
  - Tasks: HS-012
  - Texas private employers may be non-subscribers. William has said ELP is likely a subscriber but will confirm. CA and CO require coverage. AU: Qld Workers' Compensation and Rehabilitation Act 2003; NSW icare; WA Workers' Compensation and Injury Management Act 2023.
  - Suggested answers: ELP subscriber; ELP non-subscriber; AU/CA/CO certificate on file

- **env_licence_or_conditioned_emp** — Does this site hold an environment-protection licence, or is a statutory environmental management plan required by a licence, development approval or authority condition? If yes, give the licence number and annual-return due date.
  - Tasks: HS-023, HS-032
  - A statutory EMP is usually required only if a licence or approval condition says so. Use current Qld titles (EP Regulation 2019 / current EPPs), not repealed 2008/2009 instruments.
  - Suggested answers: No licence and no conditioned EMP; Licence held (give number); Conditioned EMP only

- **rcra_generator_category** — What is the El Paso RCRA hazardous-waste generator category (VSQG, SQG or LQG)? Is any AU site a licensed waste facility?
  - Tasks: HS-025
  - Category drives US duties under 40 CFR 262. Qld: Waste Reduction and Recycling Act 2011; also NSW POEO Act 1997 / Waste Regulation; WA Waste Avoidance and Resource Recovery Act 2007 / Controlled Waste Regulations 2004.
  - Suggested answers: ELP VSQG; ELP SQG; ELP LQG; AU licensed waste facility; Neither

- **tpdes_status** — Is El Paso a TPDES industrial stormwater permittee under TXR050000, a no-exposure site, or not applicable? If a permittee, what is the current expiry/renewal date? Any AU stormwater licence or approval?
  - Tasks: HS-026
  - Not every office or light site needs a permit.
  - Suggested answers: ELP TXR050000 permittee; ELP no-exposure; Not applicable; AU licence/approval (give details)

- **air_authorisation** — Does El Paso hold a Texas air authorisation (30 TAC Chapter 116 NSR and/or Chapter 106 permit-by-rule)? Are there any AU environmental-licence air conditions for welding, coating or testing fumes?
  - Tasks: HS-027
  - OSHA 1910.1000 is an occupational exposure table, not an air-permit condition.
  - Suggested answers: ELP PBR (ch 106); ELP NSR (ch 116); None; AU air conditions (give details)

- **npi_thresholds_met** — Do any Australian site's activities or emissions meet a National Pollutant Inventory threshold for any listed substance?
  - Tasks: HS-028
  - Reporting year due 30 September. Unlikely for small sites, but confirm against the NPI NEPM threshold table and site substances.
  - Suggested answers: Yes (list substances); No; Not yet checked

- **nger_thresholds_met** — Does Aletek meet NGER Act thresholds (corporate 50 kt CO2-e or 200 TJ; facility 25 kt or 100 TJ)? Confirm energy use rather than assume.
  - Tasks: HS-029
  - Due 31 October. Aletek is unlikely to meet the thresholds.
  - Suggested answers: Below thresholds; Facility threshold met; Corporate threshold met; Not yet checked *(also listed under Company-level)*

- **registrable_plant** — What registrable plant is actually on site (certain cranes, pressure vessels, lifts, boilers, etc. under WHS Chapter 5 / Schedule 5 — state schedules are closely aligned but not identical)?
  - Tasks: HS-045
  - Item and design registration are not the same as an 'annual inspection'. OSHA 1910.212 is guarding, not a registration scheme.

- **pressure_equipment_inventory** — List pressure equipment and compressed-air receivers on site, with hazard level (AS 4343) where known. Inspection intervals depend on hazard level and AS/NZS 3788 tables, not a universal annual date. Any OSHA 1910.169 air receivers at El Paso?
  - Tasks: HS-052
  - WHS Regulation Chapter 5 Part 5.3; AS/NZS 3788; AS 4343.

- **schedule11_manifest** — Do any hazardous chemicals on site exceed a WHS Regulation Schedule 11 manifest quantity (r 347)? Attach or confirm the inventory check.
  - Tasks: HS-065
  - A manifest is required only if a Schedule 11 hazardous chemical exceeds the manifest quantity. AS 1940 / AS 3780 remain relevant below manifest level.
  - Suggested answers: Yes — manifest required; No — below manifest quantities; Not yet checked

- **ceramic_fibre_materials** — Which ceramic-fibre, RCS or MMMF insulation products are actually used in thermal-blanket / exhaust work, and which exposure standard applies?
  - Tasks: HS-070
  - WHS Chapter 7 / WEL and OSHA 1910.1000 are the right hooks once the substance is known.
  - Suggested answers: Not used; Used (list products and SDS)

- **cmv_vehicles** — What company / delivery vehicles are used at this site, and is any US vehicle a commercial motor vehicle (generally 10,001 lb GVWR or other FMCSA CMV definitions) in interstate or applicable intrastate commerce?
  - Tasks: HS-081
  - Local light vehicles are usually outside FMCSA; they remain under state traffic law and OSHA/WHS. Pre-trip 396.13 / 392.7 apply only to CMVs.
  - Suggested answers: Light vehicles only; US CMV (FMCSA 49 CFR 390–396 applies); Mix (list)

## Mackay (MKY) — Queensland

- **occupier** — Who is the legal occupier for the annual occupier's statement — Aletek or the landlord/owner? (If tenanted, the tenant signs; if owner-occupied or there is no occupier, the owner signs.)
  - Tasks: FS-001
  - BFSR 2008 s 55A; QDC MP6.1 (yearly). Duty applies to the occupier of a building with prescribed fire safety installations.
  - Suggested answers: Aletek (tenant); Landlord/owner; Other (name)

- **building_class** — What is the NCC building class for each building on the site?
  - Tasks: FS-007
  - Needed to decide whether the site is a high occupancy building (s 34).

- **normal_headcount** — How many workers are normally employed at this workplace?
  - Tasks: FS-007
  - A Fire Safety Adviser is required only for a high occupancy building: Class 2, 3, 5, 6, 7b, 8, 9a or 9b workplace with 30 or more workers normally employed (BFSR s 34; QFD information sheet). One adviser may cover more than one building (s 34(2)). Qualification must have been issued within the last 3 years.

- **has_accommodation_sou** — Are there any Class 2/3 sole-occupancy units or other accommodation units on the site?
  - Tasks: FS-016
  - Smoke-alarm duties in BFSR Part 5A and ss 47–48 apply to domestic dwellings and accommodation units, not typical industrial/office workplaces. Expected to be No.
  - Suggested answers: No; Yes

- **fire_contractor_licence_classes** — Which fire-protection contractor licence / accreditation classes does Aletek actually use at this site (Qld QBCC fire occupational licences; NSW accredited practitioner (fire safety) for AFSS assessments; WA fire-occupation licensing)?
  - Tasks: FS-047
  - Exact class names should be taken from the current regulator lists.

- **pre_incident_plan_required** — Does the local fire service require a pre-incident plan or site plan, or is it only recommended (or required only under a monitored-alarm contract)?
  - Tasks: FS-057
  - No general statutory duty was confirmed requiring every occupier to lodge a pre-incident plan in Qld, NSW or WA.
  - Suggested answers: Required by AHJ; Required by monitoring contract; Recommended only; Not required; Unknown

- **workers_comp_status** — Is the El Paso establishment a Texas workers' compensation subscriber? If yes, attach the broker certificate. (AU sites: keep the relevant WorkCover/icare certificate current.)
  - Tasks: HS-012
  - Texas private employers may be non-subscribers. William has said ELP is likely a subscriber but will confirm. CA and CO require coverage. AU: Qld Workers' Compensation and Rehabilitation Act 2003; NSW icare; WA Workers' Compensation and Injury Management Act 2023.
  - Suggested answers: ELP subscriber; ELP non-subscriber; AU/CA/CO certificate on file

- **env_licence_or_conditioned_emp** — Does this site hold an environment-protection licence, or is a statutory environmental management plan required by a licence, development approval or authority condition? If yes, give the licence number and annual-return due date.
  - Tasks: HS-023, HS-032
  - A statutory EMP is usually required only if a licence or approval condition says so. Use current Qld titles (EP Regulation 2019 / current EPPs), not repealed 2008/2009 instruments.
  - Suggested answers: No licence and no conditioned EMP; Licence held (give number); Conditioned EMP only

- **rcra_generator_category** — What is the El Paso RCRA hazardous-waste generator category (VSQG, SQG or LQG)? Is any AU site a licensed waste facility?
  - Tasks: HS-025
  - Category drives US duties under 40 CFR 262. Qld: Waste Reduction and Recycling Act 2011; also NSW POEO Act 1997 / Waste Regulation; WA Waste Avoidance and Resource Recovery Act 2007 / Controlled Waste Regulations 2004.
  - Suggested answers: ELP VSQG; ELP SQG; ELP LQG; AU licensed waste facility; Neither

- **tpdes_status** — Is El Paso a TPDES industrial stormwater permittee under TXR050000, a no-exposure site, or not applicable? If a permittee, what is the current expiry/renewal date? Any AU stormwater licence or approval?
  - Tasks: HS-026
  - Not every office or light site needs a permit.
  - Suggested answers: ELP TXR050000 permittee; ELP no-exposure; Not applicable; AU licence/approval (give details)

- **air_authorisation** — Does El Paso hold a Texas air authorisation (30 TAC Chapter 116 NSR and/or Chapter 106 permit-by-rule)? Are there any AU environmental-licence air conditions for welding, coating or testing fumes?
  - Tasks: HS-027
  - OSHA 1910.1000 is an occupational exposure table, not an air-permit condition.
  - Suggested answers: ELP PBR (ch 106); ELP NSR (ch 116); None; AU air conditions (give details)

- **npi_thresholds_met** — Do any Australian site's activities or emissions meet a National Pollutant Inventory threshold for any listed substance?
  - Tasks: HS-028
  - Reporting year due 30 September. Unlikely for small sites, but confirm against the NPI NEPM threshold table and site substances.
  - Suggested answers: Yes (list substances); No; Not yet checked

- **nger_thresholds_met** — Does Aletek meet NGER Act thresholds (corporate 50 kt CO2-e or 200 TJ; facility 25 kt or 100 TJ)? Confirm energy use rather than assume.
  - Tasks: HS-029
  - Due 31 October. Aletek is unlikely to meet the thresholds.
  - Suggested answers: Below thresholds; Facility threshold met; Corporate threshold met; Not yet checked *(also listed under Company-level)*

- **registrable_plant** — What registrable plant is actually on site (certain cranes, pressure vessels, lifts, boilers, etc. under WHS Chapter 5 / Schedule 5 — state schedules are closely aligned but not identical)?
  - Tasks: HS-045
  - Item and design registration are not the same as an 'annual inspection'. OSHA 1910.212 is guarding, not a registration scheme.

- **pressure_equipment_inventory** — List pressure equipment and compressed-air receivers on site, with hazard level (AS 4343) where known. Inspection intervals depend on hazard level and AS/NZS 3788 tables, not a universal annual date. Any OSHA 1910.169 air receivers at El Paso?
  - Tasks: HS-052
  - WHS Regulation Chapter 5 Part 5.3; AS/NZS 3788; AS 4343.

- **schedule11_manifest** — Do any hazardous chemicals on site exceed a WHS Regulation Schedule 11 manifest quantity (r 347)? Attach or confirm the inventory check.
  - Tasks: HS-065
  - A manifest is required only if a Schedule 11 hazardous chemical exceeds the manifest quantity. AS 1940 / AS 3780 remain relevant below manifest level.
  - Suggested answers: Yes — manifest required; No — below manifest quantities; Not yet checked

- **ceramic_fibre_materials** — Which ceramic-fibre, RCS or MMMF insulation products are actually used in thermal-blanket / exhaust work, and which exposure standard applies?
  - Tasks: HS-070
  - WHS Chapter 7 / WEL and OSHA 1910.1000 are the right hooks once the substance is known.
  - Suggested answers: Not used; Used (list products and SDS)

- **cmv_vehicles** — What company / delivery vehicles are used at this site, and is any US vehicle a commercial motor vehicle (generally 10,001 lb GVWR or other FMCSA CMV definitions) in interstate or applicable intrastate commerce?
  - Tasks: HS-081
  - Local light vehicles are usually outside FMCSA; they remain under state traffic law and OSHA/WHS. Pre-trip 396.13 / 392.7 apply only to CMVs.
  - Suggested answers: Light vehicles only; US CMV (FMCSA 49 CFR 390–396 applies); Mix (list)

## Rutherford (RUT) — New South Wales

- **fire_contractor_licence_classes** — Which fire-protection contractor licence / accreditation classes does Aletek actually use at this site (Qld QBCC fire occupational licences; NSW accredited practitioner (fire safety) for AFSS assessments; WA fire-occupation licensing)?
  - Tasks: FS-047
  - Exact class names should be taken from the current regulator lists.

- **pre_incident_plan_required** — Does the local fire service require a pre-incident plan or site plan, or is it only recommended (or required only under a monitored-alarm contract)?
  - Tasks: FS-057
  - No general statutory duty was confirmed requiring every occupier to lodge a pre-incident plan in Qld, NSW or WA.
  - Suggested answers: Required by AHJ; Required by monitoring contract; Recommended only; Not required; Unknown

- **workers_comp_status** — Is the El Paso establishment a Texas workers' compensation subscriber? If yes, attach the broker certificate. (AU sites: keep the relevant WorkCover/icare certificate current.)
  - Tasks: HS-012
  - Texas private employers may be non-subscribers. William has said ELP is likely a subscriber but will confirm. CA and CO require coverage. AU: Qld Workers' Compensation and Rehabilitation Act 2003; NSW icare; WA Workers' Compensation and Injury Management Act 2023.
  - Suggested answers: ELP subscriber; ELP non-subscriber; AU/CA/CO certificate on file

- **env_licence_or_conditioned_emp** — Does this site hold an environment-protection licence, or is a statutory environmental management plan required by a licence, development approval or authority condition? If yes, give the licence number and annual-return due date.
  - Tasks: HS-023, HS-032
  - A statutory EMP is usually required only if a licence or approval condition says so. Use current Qld titles (EP Regulation 2019 / current EPPs), not repealed 2008/2009 instruments.
  - Suggested answers: No licence and no conditioned EMP; Licence held (give number); Conditioned EMP only

- **rcra_generator_category** — What is the El Paso RCRA hazardous-waste generator category (VSQG, SQG or LQG)? Is any AU site a licensed waste facility?
  - Tasks: HS-025
  - Category drives US duties under 40 CFR 262. Qld: Waste Reduction and Recycling Act 2011; also NSW POEO Act 1997 / Waste Regulation; WA Waste Avoidance and Resource Recovery Act 2007 / Controlled Waste Regulations 2004.
  - Suggested answers: ELP VSQG; ELP SQG; ELP LQG; AU licensed waste facility; Neither

- **tpdes_status** — Is El Paso a TPDES industrial stormwater permittee under TXR050000, a no-exposure site, or not applicable? If a permittee, what is the current expiry/renewal date? Any AU stormwater licence or approval?
  - Tasks: HS-026
  - Not every office or light site needs a permit.
  - Suggested answers: ELP TXR050000 permittee; ELP no-exposure; Not applicable; AU licence/approval (give details)

- **air_authorisation** — Does El Paso hold a Texas air authorisation (30 TAC Chapter 116 NSR and/or Chapter 106 permit-by-rule)? Are there any AU environmental-licence air conditions for welding, coating or testing fumes?
  - Tasks: HS-027
  - OSHA 1910.1000 is an occupational exposure table, not an air-permit condition.
  - Suggested answers: ELP PBR (ch 106); ELP NSR (ch 116); None; AU air conditions (give details)

- **npi_thresholds_met** — Do any Australian site's activities or emissions meet a National Pollutant Inventory threshold for any listed substance?
  - Tasks: HS-028
  - Reporting year due 30 September. Unlikely for small sites, but confirm against the NPI NEPM threshold table and site substances.
  - Suggested answers: Yes (list substances); No; Not yet checked

- **nger_thresholds_met** — Does Aletek meet NGER Act thresholds (corporate 50 kt CO2-e or 200 TJ; facility 25 kt or 100 TJ)? Confirm energy use rather than assume.
  - Tasks: HS-029
  - Due 31 October. Aletek is unlikely to meet the thresholds.
  - Suggested answers: Below thresholds; Facility threshold met; Corporate threshold met; Not yet checked *(also listed under Company-level)*

- **registrable_plant** — What registrable plant is actually on site (certain cranes, pressure vessels, lifts, boilers, etc. under WHS Chapter 5 / Schedule 5 — state schedules are closely aligned but not identical)?
  - Tasks: HS-045
  - Item and design registration are not the same as an 'annual inspection'. OSHA 1910.212 is guarding, not a registration scheme.

- **pressure_equipment_inventory** — List pressure equipment and compressed-air receivers on site, with hazard level (AS 4343) where known. Inspection intervals depend on hazard level and AS/NZS 3788 tables, not a universal annual date. Any OSHA 1910.169 air receivers at El Paso?
  - Tasks: HS-052
  - WHS Regulation Chapter 5 Part 5.3; AS/NZS 3788; AS 4343.

- **schedule11_manifest** — Do any hazardous chemicals on site exceed a WHS Regulation Schedule 11 manifest quantity (r 347)? Attach or confirm the inventory check.
  - Tasks: HS-065
  - A manifest is required only if a Schedule 11 hazardous chemical exceeds the manifest quantity. AS 1940 / AS 3780 remain relevant below manifest level.
  - Suggested answers: Yes — manifest required; No — below manifest quantities; Not yet checked

- **ceramic_fibre_materials** — Which ceramic-fibre, RCS or MMMF insulation products are actually used in thermal-blanket / exhaust work, and which exposure standard applies?
  - Tasks: HS-070
  - WHS Chapter 7 / WEL and OSHA 1910.1000 are the right hooks once the substance is known.
  - Suggested answers: Not used; Used (list products and SDS)

- **cmv_vehicles** — What company / delivery vehicles are used at this site, and is any US vehicle a commercial motor vehicle (generally 10,001 lb GVWR or other FMCSA CMV definitions) in interstate or applicable intrastate commerce?
  - Tasks: HS-081
  - Local light vehicles are usually outside FMCSA; they remain under state traffic law and OSHA/WHS. Pre-trip 396.13 / 392.7 apply only to CMVs.
  - Suggested answers: Light vehicles only; US CMV (FMCSA 49 CFR 390–396 applies); Mix (list)

## Perth (PER) — Western Australia

- **dfes_monitored_alarm** — Does the Perth site have a DFES-monitored fire alarm, and what are the current DFES false-alarm / monitoring fee arrangements?
  - Tasks: FS-023
  - Cite Fire and Emergency Services Act 1998 (WA) and current DFES terms.
  - Suggested answers: Yes, DFES-monitored; Monitored by a private station; Not monitored; Unknown

- **fire_contractor_licence_classes** — Which fire-protection contractor licence / accreditation classes does Aletek actually use at this site (Qld QBCC fire occupational licences; NSW accredited practitioner (fire safety) for AFSS assessments; WA fire-occupation licensing)?
  - Tasks: FS-047
  - Exact class names should be taken from the current regulator lists.

- **pre_incident_plan_required** — Does the local fire service require a pre-incident plan or site plan, or is it only recommended (or required only under a monitored-alarm contract)?
  - Tasks: FS-057
  - No general statutory duty was confirmed requiring every occupier to lodge a pre-incident plan in Qld, NSW or WA.
  - Suggested answers: Required by AHJ; Required by monitoring contract; Recommended only; Not required; Unknown

- **workers_comp_status** — Is the El Paso establishment a Texas workers' compensation subscriber? If yes, attach the broker certificate. (AU sites: keep the relevant WorkCover/icare certificate current.)
  - Tasks: HS-012
  - Texas private employers may be non-subscribers. William has said ELP is likely a subscriber but will confirm. CA and CO require coverage. AU: Qld Workers' Compensation and Rehabilitation Act 2003; NSW icare; WA Workers' Compensation and Injury Management Act 2023.
  - Suggested answers: ELP subscriber; ELP non-subscriber; AU/CA/CO certificate on file

- **env_licence_or_conditioned_emp** — Does this site hold an environment-protection licence, or is a statutory environmental management plan required by a licence, development approval or authority condition? If yes, give the licence number and annual-return due date.
  - Tasks: HS-023, HS-032
  - A statutory EMP is usually required only if a licence or approval condition says so. Use current Qld titles (EP Regulation 2019 / current EPPs), not repealed 2008/2009 instruments.
  - Suggested answers: No licence and no conditioned EMP; Licence held (give number); Conditioned EMP only

- **rcra_generator_category** — What is the El Paso RCRA hazardous-waste generator category (VSQG, SQG or LQG)? Is any AU site a licensed waste facility?
  - Tasks: HS-025
  - Category drives US duties under 40 CFR 262. Qld: Waste Reduction and Recycling Act 2011; also NSW POEO Act 1997 / Waste Regulation; WA Waste Avoidance and Resource Recovery Act 2007 / Controlled Waste Regulations 2004.
  - Suggested answers: ELP VSQG; ELP SQG; ELP LQG; AU licensed waste facility; Neither

- **tpdes_status** — Is El Paso a TPDES industrial stormwater permittee under TXR050000, a no-exposure site, or not applicable? If a permittee, what is the current expiry/renewal date? Any AU stormwater licence or approval?
  - Tasks: HS-026
  - Not every office or light site needs a permit.
  - Suggested answers: ELP TXR050000 permittee; ELP no-exposure; Not applicable; AU licence/approval (give details)

- **air_authorisation** — Does El Paso hold a Texas air authorisation (30 TAC Chapter 116 NSR and/or Chapter 106 permit-by-rule)? Are there any AU environmental-licence air conditions for welding, coating or testing fumes?
  - Tasks: HS-027
  - OSHA 1910.1000 is an occupational exposure table, not an air-permit condition.
  - Suggested answers: ELP PBR (ch 106); ELP NSR (ch 116); None; AU air conditions (give details)

- **npi_thresholds_met** — Do any Australian site's activities or emissions meet a National Pollutant Inventory threshold for any listed substance?
  - Tasks: HS-028
  - Reporting year due 30 September. Unlikely for small sites, but confirm against the NPI NEPM threshold table and site substances.
  - Suggested answers: Yes (list substances); No; Not yet checked

- **nger_thresholds_met** — Does Aletek meet NGER Act thresholds (corporate 50 kt CO2-e or 200 TJ; facility 25 kt or 100 TJ)? Confirm energy use rather than assume.
  - Tasks: HS-029
  - Due 31 October. Aletek is unlikely to meet the thresholds.
  - Suggested answers: Below thresholds; Facility threshold met; Corporate threshold met; Not yet checked *(also listed under Company-level)*

- **registrable_plant** — What registrable plant is actually on site (certain cranes, pressure vessels, lifts, boilers, etc. under WHS Chapter 5 / Schedule 5 — state schedules are closely aligned but not identical)?
  - Tasks: HS-045
  - Item and design registration are not the same as an 'annual inspection'. OSHA 1910.212 is guarding, not a registration scheme.

- **pressure_equipment_inventory** — List pressure equipment and compressed-air receivers on site, with hazard level (AS 4343) where known. Inspection intervals depend on hazard level and AS/NZS 3788 tables, not a universal annual date. Any OSHA 1910.169 air receivers at El Paso?
  - Tasks: HS-052
  - WHS Regulation Chapter 5 Part 5.3; AS/NZS 3788; AS 4343.

- **schedule11_manifest** — Do any hazardous chemicals on site exceed a WHS Regulation Schedule 11 manifest quantity (r 347)? Attach or confirm the inventory check.
  - Tasks: HS-065
  - A manifest is required only if a Schedule 11 hazardous chemical exceeds the manifest quantity. AS 1940 / AS 3780 remain relevant below manifest level.
  - Suggested answers: Yes — manifest required; No — below manifest quantities; Not yet checked

- **ceramic_fibre_materials** — Which ceramic-fibre, RCS or MMMF insulation products are actually used in thermal-blanket / exhaust work, and which exposure standard applies?
  - Tasks: HS-070
  - WHS Chapter 7 / WEL and OSHA 1910.1000 are the right hooks once the substance is known.
  - Suggested answers: Not used; Used (list products and SDS)

- **cmv_vehicles** — What company / delivery vehicles are used at this site, and is any US vehicle a commercial motor vehicle (generally 10,001 lb GVWR or other FMCSA CMV definitions) in interstate or applicable intrastate commerce?
  - Tasks: HS-081
  - Local light vehicles are usually outside FMCSA; they remain under state traffic law and OSHA/WHS. Pre-trip 396.13 / 392.7 apply only to CMVs.
  - Suggested answers: Light vehicles only; US CMV (FMCSA 49 CFR 390–396 applies); Mix (list)

## El Paso (ELP) — Texas, only US manufacturing site

- **extinguisher_policy** — What is El Paso's written fire policy: total evacuation (extinguishers not for employee use), or are employees expected to use extinguishers on incipient fires?
  - Tasks: FS-063
  - If extinguishers are provided for employee use: education on hire and at least annually (1910.157(g)(1)–(2)).
  - Suggested answers: Total evacuation (1910.157(b) exemption may apply if EAP/FPP meet 1910.38/39); Employees expected to use extinguishers (1910.157(g) annual training applies); Designated fire-fighters only (g)(3)–(4)

- **adopted_fire_code_and_drill_rule** — What fire-code edition has the city adopted, and what evacuation-drill frequency does the AHJ require?
  - Tasks: FS-065, FS-086, FS-087
  - OSHA 1910.38 does not set a drill frequency. Annual is a reasonable default until the AHJ rule is confirmed. El Paso: confirm IFC year and operational permits. Denver: Denver Fire Code (typically IFC-based). LA and San Francisco: California Fire Code plus city amendments. California is a Cal/OSHA state-plan state.

- **operational_permits** — Which El Paso Fire Department operational permits and inspection certificates does the site need, and are they current?
  - Tasks: FS-086
  - Binding document is the fire code edition adopted by the City of El Paso.

- **alarm_monitoring_interval** — What signal-transmission / central-station test interval is required by the monitoring contract and the adopted NFPA 72 edition?
  - Tasks: FS-070
  - Quarterly is a common industry interval but was not verified from the current NFPA 72 table. Confirm against the contract and adopted edition.

- **has_sprinklers** — Is an automatic sprinkler system installed?
  - Tasks: FS-071, FS-072, FS-073, FS-074
  - If yes, NFPA 25 ITM applies (weekly/monthly gauge and valve checks depend on wet vs dry); OSHA 1910.159 also applies. Generate FS-071 to FS-074 only if installed.
  - Suggested answers: Yes — wet; Yes — dry; Yes — other; No

- **has_standpipe** — Is a standpipe and hose system installed?
  - Tasks: FS-076
  - OSHA 1910.158; hose test/inspection intervals in NFPA 25.
  - Suggested answers: Yes; No

- **has_private_hydrants** — Are there private fire hydrants on the site?
  - Tasks: FS-077
  - Annual private-hydrant operation/flow is a standard NFPA 25 item.
  - Suggested answers: Yes; No

- **fixed_extinguishing_systems** — Which fixed extinguishing systems, if any, exist (paint booth, kitchen hood, clean agent, other)?
  - Tasks: FS-081
  - OSHA 1910.160 is the general rule. Interval is typically semi-annual for many of these systems.
  - Suggested answers: None; Paint booth (NFPA 17/17A); Kitchen hood (NFPA 96); Clean agent (NFPA 2001); Other

- **workers_comp_status** — Is the El Paso establishment a Texas workers' compensation subscriber? If yes, attach the broker certificate. (AU sites: keep the relevant WorkCover/icare certificate current.)
  - Tasks: HS-012
  - Texas private employers may be non-subscribers. William has said ELP is likely a subscriber but will confirm. CA and CO require coverage. AU: Qld Workers' Compensation and Rehabilitation Act 2003; NSW icare; WA Workers' Compensation and Injury Management Act 2023.
  - Suggested answers: ELP subscriber; ELP non-subscriber; AU/CA/CO certificate on file

- **rcra_generator_category** — What is the El Paso RCRA hazardous-waste generator category (VSQG, SQG or LQG)? Is any AU site a licensed waste facility?
  - Tasks: HS-025
  - Category drives US duties under 40 CFR 262. Qld: Waste Reduction and Recycling Act 2011; also NSW POEO Act 1997 / Waste Regulation; WA Waste Avoidance and Resource Recovery Act 2007 / Controlled Waste Regulations 2004.
  - Suggested answers: ELP VSQG; ELP SQG; ELP LQG; AU licensed waste facility; Neither

- **tpdes_status** — Is El Paso a TPDES industrial stormwater permittee under TXR050000, a no-exposure site, or not applicable? If a permittee, what is the current expiry/renewal date? Any AU stormwater licence or approval?
  - Tasks: HS-026
  - Not every office or light site needs a permit.
  - Suggested answers: ELP TXR050000 permittee; ELP no-exposure; Not applicable; AU licence/approval (give details)

- **air_authorisation** — Does El Paso hold a Texas air authorisation (30 TAC Chapter 116 NSR and/or Chapter 106 permit-by-rule)? Are there any AU environmental-licence air conditions for welding, coating or testing fumes?
  - Tasks: HS-027
  - OSHA 1910.1000 is an occupational exposure table, not an air-permit condition.
  - Suggested answers: ELP PBR (ch 106); ELP NSR (ch 116); None; AU air conditions (give details)

- **tri_thresholds_met** — Does the El Paso chemical inventory meet an EPA TRI threshold (generally 25,000 lb manufactured/processed, 10,000 lb otherwise used; lower for PBTs)?
  - Tasks: HS-031
  - TRI Form R / Form A due 1 July. Manufacturing NAICS 31–33 is generally in sector scope; chemical thresholds still have to be checked.
  - Suggested answers: Yes — Form R/A required; No; Not yet checked

- **registrable_plant** — What registrable plant is actually on site (certain cranes, pressure vessels, lifts, boilers, etc. under WHS Chapter 5 / Schedule 5 — state schedules are closely aligned but not identical)?
  - Tasks: HS-045
  - Item and design registration are not the same as an 'annual inspection'. OSHA 1910.212 is guarding, not a registration scheme.

- **pressure_equipment_inventory** — List pressure equipment and compressed-air receivers on site, with hazard level (AS 4343) where known. Inspection intervals depend on hazard level and AS/NZS 3788 tables, not a universal annual date. Any OSHA 1910.169 air receivers at El Paso?
  - Tasks: HS-052
  - WHS Regulation Chapter 5 Part 5.3; AS/NZS 3788; AS 4343.

- **schedule11_manifest** — Do any hazardous chemicals on site exceed a WHS Regulation Schedule 11 manifest quantity (r 347)? Attach or confirm the inventory check.
  - Tasks: HS-065
  - A manifest is required only if a Schedule 11 hazardous chemical exceeds the manifest quantity. AS 1940 / AS 3780 remain relevant below manifest level.
  - Suggested answers: Yes — manifest required; No — below manifest quantities; Not yet checked

- **ceramic_fibre_materials** — Which ceramic-fibre, RCS or MMMF insulation products are actually used in thermal-blanket / exhaust work, and which exposure standard applies?
  - Tasks: HS-070
  - WHS Chapter 7 / WEL and OSHA 1910.1000 are the right hooks once the substance is known.
  - Suggested answers: Not used; Used (list products and SDS)

- **bbp_occupational_exposure** — Do any El Paso employees have occupational exposure to blood or other potentially infectious materials under OSHA 1910.1030 (for example designated first-aiders or clinic staff)?
  - Tasks: HS-077
  - Not automatic for every factory. If it applies: written exposure-control plan, annual training, and other 1910.1030 duties.
  - Suggested answers: Yes — 1910.1030 applies; No occupational exposure

- **cmv_vehicles** — What company / delivery vehicles are used at this site, and is any US vehicle a commercial motor vehicle (generally 10,001 lb GVWR or other FMCSA CMV definitions) in interstate or applicable intrastate commerce?
  - Tasks: HS-081
  - Local light vehicles are usually outside FMCSA; they remain under state traffic law and OSHA/WHS. Pre-trip 396.13 / 392.7 apply only to CMVs.
  - Suggested answers: Light vehicles only; US CMV (FMCSA 49 CFR 390–396 applies); Mix (list)

- **osha_300a_certifier** — Who will certify the OSHA 300A as a 1904.32(b)(4) company executive? (Allowed: a corporate officer, the highest-ranking official at the El Paso establishment, or that official's immediate supervisor. Global HSEQ Manager does not automatically qualify. The COO would usually qualify as an officer.)
  - Tasks: HS-084
  - Post 1 February–30 April. 1904.35 is employee involvement, not the certifier rule. William's HSEQ role is not enough by itself.
  - Suggested answers: COO (name); Highest-ranking official at ELP (name); That official's immediate supervisor (name); Other officer (name) *(also listed under Company-level)*

- **elp_peak_employment** — What was the El Paso establishment's peak employment in the reporting year (the El Paso site alone, not company-wide)? If 20 or more, the 300A must be e-filed by 2 March (1904.41(c); Appendix A includes manufacturing NAICS 31–33). 300/301 case data is only required for 100+ employees in Appendix B industries.
  - Tasks: HS-085
  - Company-wide peak was 24 in 2025, which may include the offices. Confirm the El Paso establishment figure. If ≥20, the 2 March 2027 300A ITA filing stands.
  - Suggested answers: Fewer than 20; 20–99; 100–249; 250 or more

## Denver (DEN) — office, Colorado (federal OSHA)

- **adopted_fire_code_and_drill_rule** — What fire-code edition has the city adopted, and what evacuation-drill frequency does the AHJ require?
  - Tasks: FS-065, FS-086, FS-087
  - OSHA 1910.38 does not set a drill frequency. Annual is a reasonable default until the AHJ rule is confirmed. El Paso: confirm IFC year and operational permits. Denver: Denver Fire Code (typically IFC-based). LA and San Francisco: California Fire Code plus city amendments. California is a Cal/OSHA state-plan state.

- **landlord_fire_certificate** — Does the landlord hold the annual fire/life-safety inspection certificate, and is the legal duty on the building owner or on Aletek as tenant?
  - Tasks: FS-087
  - Landlord certificates are a practical control; in many multi-tenant offices the legal duty sits with the building owner.
  - Suggested answers: Landlord holds certificate; owner duty; Aletek must obtain/hold it; Shared / other

- **alarm_monitoring_interval** — What signal-transmission / central-station test interval is required by the monitoring contract and the adopted NFPA 72 edition?
  - Tasks: FS-070
  - Quarterly is a common industry interval but was not verified from the current NFPA 72 table. Confirm against the contract and adopted edition.

- **workers_comp_status** — Is the El Paso establishment a Texas workers' compensation subscriber? If yes, attach the broker certificate. (AU sites: keep the relevant WorkCover/icare certificate current.)
  - Tasks: HS-012
  - Texas private employers may be non-subscribers. William has said ELP is likely a subscriber but will confirm. CA and CO require coverage. AU: Qld Workers' Compensation and Rehabilitation Act 2003; NSW icare; WA Workers' Compensation and Injury Management Act 2023.
  - Suggested answers: ELP subscriber; ELP non-subscriber; AU/CA/CO certificate on file

## Los Angeles (LAX) — office, California (Cal/OSHA state plan)

- **adopted_fire_code_and_drill_rule** — What fire-code edition has the city adopted, and what evacuation-drill frequency does the AHJ require?
  - Tasks: FS-065, FS-086, FS-087
  - OSHA 1910.38 does not set a drill frequency. Annual is a reasonable default until the AHJ rule is confirmed. El Paso: confirm IFC year and operational permits. Denver: Denver Fire Code (typically IFC-based). LA and San Francisco: California Fire Code plus city amendments. California is a Cal/OSHA state-plan state.

- **landlord_fire_certificate** — Does the landlord hold the annual fire/life-safety inspection certificate, and is the legal duty on the building owner or on Aletek as tenant?
  - Tasks: FS-087
  - Landlord certificates are a practical control; in many multi-tenant offices the legal duty sits with the building owner.
  - Suggested answers: Landlord holds certificate; owner duty; Aletek must obtain/hold it; Shared / other

- **alarm_monitoring_interval** — What signal-transmission / central-station test interval is required by the monitoring contract and the adopted NFPA 72 edition?
  - Tasks: FS-070
  - Quarterly is a common industry interval but was not verified from the current NFPA 72 table. Confirm against the contract and adopted edition.

- **workers_comp_status** — Is the El Paso establishment a Texas workers' compensation subscriber? If yes, attach the broker certificate. (AU sites: keep the relevant WorkCover/icare certificate current.)
  - Tasks: HS-012
  - Texas private employers may be non-subscribers. William has said ELP is likely a subscriber but will confirm. CA and CO require coverage. AU: Qld Workers' Compensation and Rehabilitation Act 2003; NSW icare; WA Workers' Compensation and Injury Management Act 2023.
  - Suggested answers: ELP subscriber; ELP non-subscriber; AU/CA/CO certificate on file

## San Francisco (SFO) — office, California (Cal/OSHA state plan)

- **adopted_fire_code_and_drill_rule** — What fire-code edition has the city adopted, and what evacuation-drill frequency does the AHJ require?
  - Tasks: FS-065, FS-086, FS-087
  - OSHA 1910.38 does not set a drill frequency. Annual is a reasonable default until the AHJ rule is confirmed. El Paso: confirm IFC year and operational permits. Denver: Denver Fire Code (typically IFC-based). LA and San Francisco: California Fire Code plus city amendments. California is a Cal/OSHA state-plan state.

- **landlord_fire_certificate** — Does the landlord hold the annual fire/life-safety inspection certificate, and is the legal duty on the building owner or on Aletek as tenant?
  - Tasks: FS-087
  - Landlord certificates are a practical control; in many multi-tenant offices the legal duty sits with the building owner.
  - Suggested answers: Landlord holds certificate; owner duty; Aletek must obtain/hold it; Shared / other

- **alarm_monitoring_interval** — What signal-transmission / central-station test interval is required by the monitoring contract and the adopted NFPA 72 edition?
  - Tasks: FS-070
  - Quarterly is a common industry interval but was not verified from the current NFPA 72 table. Confirm against the contract and adopted edition.

- **workers_comp_status** — Is the El Paso establishment a Texas workers' compensation subscriber? If yes, attach the broker certificate. (AU sites: keep the relevant WorkCover/icare certificate current.)
  - Tasks: HS-012
  - Texas private employers may be non-subscribers. William has said ELP is likely a subscriber but will confirm. CA and CO require coverage. AU: Qld Workers' Compensation and Rehabilitation Act 2003; NSW icare; WA Workers' Compensation and Injury Management Act 2023.
  - Suggested answers: ELP subscriber; ELP non-subscriber; AU/CA/CO certificate on file

## Related settings from corrected rows (not in the 35)

These came up in Compliance Watch's corrections as 'only if installed' or 'interval depends on site type'. They are also `SiteSetting` / `asset_flags` values, not hard-coded, but they were not counted in the 35.

- **has_ewis** (BDG, MKY, RUT, PER) — Is an EWIS/EWAS installed? Tasks: FS-034. Corrected row; only if installed.
- **has_sprinklers_au** (BDG, MKY, RUT, PER) — Is an automatic sprinkler system installed? Tasks: FS-035. Corrected row; only if installed.
- **has_hydrants_au** (BDG, MKY, RUT, PER) — Is a fire hydrant system installed? Tasks: FS-036. Corrected row; only if installed.
- **has_fire_pump_au** (BDG, MKY, RUT, PER) — Are hydrant/sprinkler pumpsets installed? Driver type? Tasks: FS-037. Corrected row. AU pumpset run test is monthly (AS 1851), not weekly.
- **has_fire_generator** (BDG, MKY, RUT, PER) — Is there a standby generator for fire systems? Tasks: FS-040. Corrected row. Do not cite AS 1851 for generator tests; use AS 3010. Interval not verified from the Standard text.
- **has_emergency_lift** (BDG, MKY, RUT, PER) — Is there an emergency lift with fire-service control? Tasks: FS-041. Corrected row. Outside AS 1851; use AS 1735 series. 6-monthly interval not verified from AS 1735.
- **has_fire_pump_elp** (ELP) — Is there a fire pump at El Paso, and is the driver diesel or electric? Tasks: FS-075. Corrected row. Diesel: weekly no-flow; electric: monthly no-flow; annual flow test (NFPA 25).
- **alarm_supervised** (ELP, DEN, LAX, SFO) — Is the employee alarm system supervised under OSHA 1910.165(d)(4)? Tasks: FS-068. Corrected row. Non-supervised systems: test every two months. Supervised circuitry: (d)(4) does not set an annual OSHA test interval.
- **has_asbestos** (BDG, MKY, RUT, PER) — Does this building contain, or is it likely to contain, asbestos or ACM? Tasks: HS-039. Corrected row. Asbestos management plan: review at least every 5 years and on r 430 triggers. Register review is event-based (r 426).
- **electrical_environment** (BDG, MKY, RUT, PER) — What is the electrical environment for test-and-tag (construction, factory/workshop, or office/low-risk)? Tasks: HS-057. Corrected row. Typical intervals: 3 months construction; 6 months factory/workshop; 5 years many offices. Not a uniform 6 months.
