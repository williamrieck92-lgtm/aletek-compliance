// Driver-neutral database layer: node:sqlite on the server, sql.js (SQLite in WebAssembly) on the iPad/iPhone.
export interface Stmt {
  run(...args: any[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...args: any[]): unknown;
  all(...args: any[]): unknown[];
}
export interface DB { prepare(sql: string): Stmt; exec(sql: string): void }

export const SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS site (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  country TEXT NOT NULL,
  jurisdiction TEXT NOT NULL,
  type TEXT,
  address TEXT,
  building_class TEXT,
  floor_area_m2 REAL,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  compliance_year_start_month INTEGER NOT NULL DEFAULT 1,
  asset_flags TEXT NOT NULL DEFAULT '{}',
  onboarding_complete INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS app_user (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  entra_object_id TEXT,
  is_guest INTEGER NOT NULL DEFAULT 0
);

-- site_id '*' = all sites
CREATE TABLE IF NOT EXISTS site_role (
  user_id INTEGER NOT NULL REFERENCES app_user(id),
  site_id TEXT NOT NULL,
  role_code TEXT NOT NULL,
  PRIMARY KEY (user_id, site_id, role_code)
);

CREATE TABLE IF NOT EXISTS task_template (
  id TEXT PRIMARY KEY,
  module TEXT NOT NULL CHECK (module IN ('fire','hse')),
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  frequency_code TEXT NOT NULL,
  legal_ref TEXT NOT NULL,
  role_code TEXT NOT NULL,
  evidence_required TEXT NOT NULL,
  evidence_min_files INTEGER NOT NULL DEFAULT 1,
  certificate_required INTEGER NOT NULL DEFAULT 0,
  sites TEXT NOT NULL,                -- JSON array of site ids
  asset_condition TEXT,               -- e.g. "has_fdas && fdas_monitored"
  anchor TEXT NOT NULL DEFAULT 'calendar' CHECK (anchor IN ('calendar','service','fixed')),
  fixed_month INTEGER, fixed_day INTEGER, fixed_window_days INTEGER,
  statutory INTEGER NOT NULL DEFAULT 0,
  requires_approval INTEGER NOT NULL DEFAULT 0,
  aims_doc_ref TEXT,
  additional_intervals TEXT NOT NULL DEFAULT '[]', -- JSON array of extra frequency codes, each generated as its own series
  frequency_from_site_setting TEXT,   -- SiteSetting key whose answer picks the cadence (config/site_fact_rules.json frequency_maps)
  flag TEXT NOT NULL DEFAULT '' CHECK (flag IN ('', 'site_fact_needed', 'verify')),
  site_fact_keys TEXT NOT NULL DEFAULT '[]', -- JSON array of SiteSetting keys this task depends on
  notes TEXT,
  verify_flag INTEGER NOT NULL DEFAULT 0,
  verify_note TEXT,
  verified_by INTEGER REFERENCES app_user(id),
  verified_on TEXT,
  verify_source TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  last_reviewed_on TEXT,
  reviewed_by INTEGER REFERENCES app_user(id)
);

CREATE TABLE IF NOT EXISTS task_template_version (
  template_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  snapshot TEXT NOT NULL,
  changed_by INTEGER,
  changed_on TEXT NOT NULL,
  PRIMARY KEY (template_id, version)
);

-- Per site/template baseline: last completion before the app existed (anchors service-based tasks)
CREATE TABLE IF NOT EXISTS task_baseline (
  template_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  last_completed_on TEXT NOT NULL,
  PRIMARY KEY (template_id, site_id)
);

CREATE TABLE IF NOT EXISTS task_instance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template_id TEXT NOT NULL REFERENCES task_template(id),
  site_id TEXT NOT NULL REFERENCES site(id),
  period_label TEXT NOT NULL,
  due_date TEXT NOT NULL,
  window_open_date TEXT NOT NULL,
  assigned_to INTEGER REFERENCES app_user(id),
  cadence TEXT,                       -- frequency of this series when it differs from the template's base frequency
  -- workflow state; date-derived states (Not started/Open/Due soon/Overdue) are computed on read.
  -- 'Pending configuration' = a required site fact is unanswered; excluded from compliance %.
  state TEXT NOT NULL DEFAULT 'Planned' CHECK (state IN ('Pending configuration','Planned','In progress','Awaiting approval','Done','Not applicable','Superseded')),
  completed_on TEXT,
  completed_by INTEGER REFERENCES app_user(id),
  result TEXT CHECK (result IN ('Pass','Fail','N/A')),
  notes TEXT,
  na_reason TEXT,
  approved_by INTEGER REFERENCES app_user(id),
  approved_on TEXT,
  due_changed_reason TEXT,
  event_ref TEXT,
  created_on TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_instance_period
  ON task_instance(template_id, site_id, period_label) WHERE state <> 'Superseded';
CREATE INDEX IF NOT EXISTS ix_instance_site_due ON task_instance(site_id, due_date);

-- Site-fact catalogue (docs/seed/site_facts.json + config/site_fact_rules.json)
CREATE TABLE IF NOT EXISTS site_fact_def (
  key TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('site_fact','setting')),
  question TEXT NOT NULL,
  options TEXT NOT NULL DEFAULT '[]',  -- JSON; [] = free text
  sites TEXT NOT NULL,                 -- JSON array of site ids the question applies to
  tasks TEXT NOT NULL DEFAULT '[]',
  notes TEXT
);

-- SiteSetting: one answer per site and key. value NULL = not answered yet. Set by HSEQ (or nominated admin) with a source.
CREATE TABLE IF NOT EXISTS site_setting (
  site_id TEXT NOT NULL REFERENCES site(id),
  key TEXT NOT NULL REFERENCES site_fact_def(key),
  value TEXT,
  source TEXT,
  answered_on TEXT,
  answered_by INTEGER REFERENCES app_user(id),
  PRIMARY KEY (site_id, key)
);

CREATE TABLE IF NOT EXISTS asset (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT NOT NULL REFERENCES site(id),
  type TEXT NOT NULL,
  serial TEXT,
  location TEXT,
  install_date TEXT,
  next_test_due TEXT,
  status TEXT NOT NULL DEFAULT 'In service'
);

CREATE TABLE IF NOT EXISTS evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_instance_id INTEGER REFERENCES task_instance(id),
  action_id INTEGER REFERENCES action(id),
  question_id INTEGER REFERENCES inspection_question(id),
  file_url TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT,
  size_bytes INTEGER,
  type TEXT NOT NULL CHECK (type IN ('photo','report','certificate','record')),
  uploaded_by INTEGER NOT NULL REFERENCES app_user(id),
  uploaded_on TEXT NOT NULL,
  captured_on TEXT,
  expires_on TEXT,
  serial_or_asset_ref TEXT,
  asset_id INTEGER REFERENCES asset(id),
  sha256 TEXT,
  scan_status TEXT NOT NULL DEFAULT 'not_scanned',
  supersedes_id INTEGER REFERENCES evidence(id),
  superseded INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS inspection (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT NOT NULL REFERENCES site(id),
  template TEXT NOT NULL CHECK (template IN ('fire_audit','hse_audit')),
  doc_no TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  conducted_on TEXT NOT NULL,
  prepared_by INTEGER REFERENCES app_user(id),
  prepared_by_name TEXT,
  personnel TEXT,
  location TEXT,
  task_instance_id INTEGER REFERENCES task_instance(id),
  status TEXT NOT NULL DEFAULT 'In progress' CHECK (status IN ('In progress','Complete')),
  score_yes INTEGER, score_total INTEGER, score_pct REAL,
  signed_off_by INTEGER REFERENCES app_user(id),
  signed_off_on TEXT,
  site_rep_name TEXT
);

CREATE TABLE IF NOT EXISTS inspection_question (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inspection_id INTEGER NOT NULL REFERENCES inspection(id),
  section_id TEXT NOT NULL,
  section_title TEXT NOT NULL,
  section_group TEXT NOT NULL,
  seq INTEGER NOT NULL,
  code TEXT NOT NULL,
  text TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'question',
  scored INTEGER NOT NULL DEFAULT 1,
  answer TEXT CHECK (answer IN ('Yes','No','N/A')),
  comment TEXT,
  flagged INTEGER NOT NULL DEFAULT 0,
  UNIQUE (inspection_id, code)
);

CREATE TABLE IF NOT EXISTS action (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT NOT NULL REFERENCES site(id),
  source TEXT NOT NULL CHECK (source IN ('task','inspection','incident')),
  source_ref TEXT,
  task_instance_id INTEGER REFERENCES task_instance(id),
  inspection_id INTEGER REFERENCES inspection(id),
  question_code TEXT,
  asset_id INTEGER REFERENCES asset(id),
  title TEXT NOT NULL,
  description TEXT,
  priority TEXT NOT NULL CHECK (priority IN ('Low','Medium','High','Critical')),
  status TEXT NOT NULL DEFAULT 'To do' CHECK (status IN ('To do','In progress','Done','Verified')),
  assignee INTEGER NOT NULL REFERENCES app_user(id),
  due_date TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES app_user(id),
  created_on TEXT NOT NULL,
  root_cause TEXT,
  closure_evidence TEXT,
  done_on TEXT,
  verified_by INTEGER REFERENCES app_user(id),
  verified_on TEXT,
  repeat_of_action_id INTEGER REFERENCES action(id)
);

CREATE TABLE IF NOT EXISTS notification (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES app_user(id),
  kind TEXT NOT NULL,
  task_instance_id INTEGER,
  action_id INTEGER,
  evidence_id INTEGER,
  dedupe_key TEXT NOT NULL UNIQUE,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  created_on TEXT NOT NULL,
  sent_on TEXT,
  channel TEXT NOT NULL DEFAULT 'in_app',
  read_on TEXT
);

CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  html TEXT NOT NULL,
  transport TEXT NOT NULL,
  status TEXT NOT NULL,
  error TEXT,
  created_on TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  change TEXT NOT NULL,
  timestamp TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS audit_log_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_log_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

-- IMS internal audits (ALK-FRM-116): plan, team, independence, meetings and report kept as JSON parts
CREATE TABLE IF NOT EXISTS ims_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  audit_no TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  sites TEXT NOT NULL DEFAULT '[]',
  standards TEXT NOT NULL DEFAULT '[]',
  start_date TEXT,
  end_date TEXT,
  status TEXT NOT NULL DEFAULT 'Planned' CHECK (status IN ('Planned','In progress','Reported','Closed')),
  parts TEXT NOT NULL DEFAULT '{}',
  task_instance_id INTEGER REFERENCES task_instance(id),
  created_by INTEGER REFERENCES app_user(id),
  created_on TEXT NOT NULL,
  report_issued_on TEXT,
  closed_on TEXT
);
CREATE TABLE IF NOT EXISTS ims_audit_item (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  audit_id INTEGER NOT NULL REFERENCES ims_audit(id),
  section_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  ref TEXT NOT NULL,
  clause TEXT,
  criteria TEXT,
  look_for TEXT,
  evidence TEXT,
  rating TEXT CHECK (rating IN ('Conforms','OFI','Minor NC','Major NC')),
  in_scope INTEGER NOT NULL DEFAULT 1,
  custom INTEGER NOT NULL DEFAULT 0,
  UNIQUE (audit_id, ref)
);
CREATE TABLE IF NOT EXISTS ims_audit_finding (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  audit_id INTEGER NOT NULL REFERENCES ims_audit(id),
  finding_no TEXT NOT NULL,
  item_id INTEGER REFERENCES ims_audit_item(id),
  ref TEXT,
  statement TEXT,
  rating TEXT NOT NULL CHECK (rating IN ('OFI','Minor NC','Major NC')),
  severity TEXT CHECK (severity IN ('High','Medium','Low','N/A')),
  ncr_no TEXT, car_no TEXT, process_owner TEXT, due_date TEXT,
  impl_verified TEXT, eff_verified TEXT,
  result TEXT CHECK (result IN ('Closed','Re-raised','Extended')),
  verified_by TEXT,
  UNIQUE (audit_id, finding_no)
);

CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS frequency (
  code TEXT PRIMARY KEY, label TEXT NOT NULL, months INTEGER, days INTEGER
);
`;

export function initSchema(db: DB): DB {
  db.exec(SCHEMA);
  return db;
}

const depth = new WeakMap<DB, number>();
/** Transaction helper; nested calls become savepoints. */
export function tx<T>(db: DB, fn: () => T): T {
  const d = depth.get(db) ?? 0;
  const sp = `sp${d}`;
  db.exec(d === 0 ? 'BEGIN' : `SAVEPOINT ${sp}`);
  depth.set(db, d + 1);
  try {
    const r = fn();
    db.exec(d === 0 ? 'COMMIT' : `RELEASE ${sp}`);
    return r;
  } catch (e) {
    db.exec(d === 0 ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
    throw e;
  } finally {
    depth.set(db, d);
  }
}

export function getSetting<T>(db: DB, key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM setting WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? (JSON.parse(row.value) as T) : fallback;
}

export function setSetting(db: DB, key: string, value: unknown) {
  db.prepare('INSERT INTO setting(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    JSON.stringify(value),
  );
}
