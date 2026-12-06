# Claude Code specs – annual compliance tools

Files
- `FIRE_SAFETY_COMPLIANCE_TOOL_SPEC.md` – 87 tasks
- `HSE_COMPLIANCE_TOOL_SPEC.md` – 93 tasks
- `seed/` – sites.json, fire_tasks.json/csv, hse_tasks.json/csv (same content as the spec tables)
- `reference/` – text extracted from the two example audit reports (use for the inspection checklist questions)

How to use
1. Put this whole folder in an empty repo (e.g. `/docs`). Keep `seed/` and `reference/`.
2. Build one tool at a time (they share sites, roles, actions and evidence – ideally one app with two modules). Start with the fire spec, Phase 0–1.
3. Ask Claude Code to finish each phase and show the acceptance criteria results before moving on.
4. Do not mark any ⚠ verify task as verified until the compliance specialist has confirmed it. Resolve the verify list first or run in 'draft' mode.

Starter prompt
> Read docs/README.md, docs/FIRE_SAFETY_COMPLIANCE_TOOL_SPEC.md and docs/HSE_COMPLIANCE_TOOL_SPEC.md. Build a single multi-site web app (React + TypeScript front end, Node or ASP.NET Core API, Azure SQL or SQLite, Microsoft Entra sign-in) with two modules, Fire Safety and HSE, that share sites, users/roles, actions and evidence. Start with Phase 0 and Phase 1 from the fire spec: load seed/sites.json and seed/fire_tasks.json, implement the recurrence engine, task list, evidence upload and overdue logic, and write tests for acceptance criteria 1–5. Propose the folder structure and data schema first, wait for my OK, then implement. Keep it simple and do not invent legal references; leave ⚠ verify items flagged.

Caveats: the example PDFs are one-off audit reports, not scheduling tools, so the schedule/recurrence design is new. Legal references are unverified until the compliance specialist signs off.
