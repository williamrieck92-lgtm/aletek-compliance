# Claude Code specs – annual compliance tools

Draft v0.2, 6 Dec 2026. Compliance Watch reviewed the library the same day (`VERIFY_RESULTS.md`): 116 rows confirmed (verify flags removed), 29 corrections applied, 35 marked **site fact needed**.

Files
- `FIRE_SAFETY_COMPLIANCE_TOOL_SPEC.md` – 87 tasks (17 site fact needed)
- `HSE_COMPLIANCE_TOOL_SPEC.md` – 95 tasks (17 site fact needed)
- `SITE_FACTS_NEEDED.md` – the 31 questions grouped by site, for William to answer
- `VERIFY_RESULTS.md` – the Compliance Watch report this version applies
- `seed/` – sites.json, fire_tasks.json/csv, hse_tasks.json/csv, site_facts.json (same content as the spec tables)
- `reference/` – text extracted from the two example audit reports (use for the inspection checklist questions)

How to use
1. Put this whole folder in an empty repo (e.g. `/docs`). Keep `seed/` and `reference/`.
2. Build one tool at a time (they share sites, roles, actions, evidence and site facts – ideally one app with two modules). Start with the fire spec, Phase 0–1.
3. Ask Claude Code to finish each phase and show the acceptance criteria results before moving on.
4. Load `seed/site_facts.json` as configurable per-site settings. Do not hard-code those values. Resolve `SITE_FACTS_NEEDED.md` with William; until a fact is answered, related tasks stay in 'Pending configuration' and are excluded from on-time compliance %.

Starter prompt
> Read docs/README.md, docs/FIRE_SAFETY_COMPLIANCE_TOOL_SPEC.md, docs/HSE_COMPLIANCE_TOOL_SPEC.md and docs/SITE_FACTS_NEEDED.md. Build a single multi-site web app (React + TypeScript front end, Node or ASP.NET Core API, Azure SQL or SQLite, Microsoft Entra sign-in) with two modules, Fire Safety and HSE, that share sites, users/roles, actions, evidence and SiteSetting values. Start with Phase 0 and Phase 1 from the fire spec: load seed/sites.json, seed/site_facts.json and seed/fire_tasks.json, implement the recurrence engine (including additional_intervals and frequency_from_site_setting), task list, evidence upload, overdue logic and a Site facts screen, and write tests for acceptance criteria 1–5 and 12. Propose the folder structure and data schema first, wait for my OK, then implement. Keep it simple, do not invent legal references, and do not hard-code site facts.

Caveats: the example PDFs are one-off audit reports, not scheduling tools, so the schedule/recurrence design is new. Legal references were reviewed by Compliance Watch on 6 Dec 2026; remaining uncertainty is listed in each spec’s section 12 and in SITE_FACTS_NEEDED.md.
