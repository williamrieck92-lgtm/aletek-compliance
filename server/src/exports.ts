import type ExcelJS from 'exceljs';
import type { DB } from './db.js';
import type { Ctx } from './access.js';
import { listTemplates } from './library.js';
import { listInstances, type InstanceFilter } from './schedule.js';
import { listActions } from './actions.js';
import { yearGrid } from './dashboard.js';
import { getInspection } from './inspections.js';
import { formatScore } from './scoring.js';
import { todayISO } from './dates.js';
import { BRAND, LOGO_DATA_URL } from './brand.js';

const STATUS_FILL: Record<string, string> = { Overdue: 'FFF4B6B6', 'Due soon': 'FFFFE08A', Done: 'FFB8E0C2', Open: 'FFDCE8F7', 'In progress': 'FFDCE8F7', 'Awaiting evidence': 'FFFFE08A', 'Awaiting approval': 'FFE5D4F5', 'Not started': 'FFF2F2F2', 'Pending configuration': 'FFFFD27A' };

function sheet(wb: ExcelJS.Workbook, name: string, columns: { header: string; key: string; width?: number }[], rows: any[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = columns.map((c) => ({ ...c, width: c.width ?? 16 }));
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A1819' } }; // Aletek charcoal
  for (const r of rows) ws.addRow(r);
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return ws;
}

/** One workbook: Task library, Task instances (filtered), Action register, Annual schedule grid, Evidence index. */
export async function excelWorkbook(db: DB, ctx: Ctx, f: InstanceFilter & { startYear?: number; startMonth?: number }) {
  // loaded on demand: exceljs is large and only needed for this export
  const { default: Excel } = await import('exceljs');
  const wb = new Excel.Workbook();
  wb.creator = 'Aletek Compliance';
  wb.created = new Date();
  const templates = listTemplates(db, { module: f.module });
  sheet(wb, 'Task library', [
    { header: 'ID', key: 'id', width: 9 }, { header: 'Module', key: 'module', width: 7 }, { header: 'Category', key: 'category', width: 30 }, { header: 'Task', key: 'title', width: 60 },
    { header: 'Frequency', key: 'frequency_code', width: 9 }, { header: 'Legal / standard ref', key: 'legal_ref', width: 50 }, { header: 'Role', key: 'role_code', width: 18 },
    { header: 'Evidence', key: 'evidence_required', width: 35 }, { header: 'Min files', key: 'evidence_min_files', width: 8 }, { header: 'Sites', key: 'sites_s', width: 30 },
    { header: 'Additional intervals', key: 'add_s', width: 12 }, { header: 'Frequency from site setting', key: 'frequency_from_site_setting', width: 18 },
    { header: 'Flag', key: 'flag', width: 16 }, { header: 'Site fact keys', key: 'keys_s', width: 30 }, { header: 'Notes', key: 'notes', width: 45 },
    { header: 'Asset condition', key: 'asset_condition', width: 22 }, { header: 'Anchor', key: 'anchor', width: 9 }, { header: 'Statutory', key: 'statutory', width: 9 },
    { header: 'Verify flag', key: 'verify_flag', width: 9 }, { header: 'Verify note', key: 'verify_note', width: 40 }, { header: 'Verified by', key: 'verified_by_name' }, { header: 'Verify source', key: 'verify_source', width: 30 },
    { header: 'AIMS ref', key: 'aims_doc_ref' }, { header: 'Version', key: 'version', width: 8 }, { header: 'Active', key: 'active', width: 7 },
  ], templates.map((t: any) => ({ ...t, sites_s: t.sites.join(', '), add_s: t.additional_intervals.join(', '), keys_s: t.site_fact_keys.join(', '), verify_flag: t.verify_flag ? 'VERIFY' : '', statutory: t.statutory ? 'Y' : '' })));

  const inst = listInstances(db, ctx, f);
  const wsI = sheet(wb, 'Task instances', [
    { header: 'Instance', key: 'id', width: 9 }, { header: 'Site', key: 'site_id', width: 6 }, { header: 'Jurisdiction', key: 'jurisdiction', width: 11 }, { header: 'Task ID', key: 'template_id', width: 9 },
    { header: 'Task', key: 'title', width: 55 }, { header: 'Period', key: 'period_label', width: 16 }, { header: 'Freq', key: 'frequency_code', width: 6 }, { header: 'Window opens', key: 'window_open_date', width: 12 }, { header: 'Due', key: 'due_date', width: 12 },
    { header: 'Status', key: 'status', width: 16 }, { header: 'Assigned to', key: 'assignee_name', width: 24 }, { header: 'Completed', key: 'completed_on', width: 12 }, { header: 'Result', key: 'result', width: 8 },
    { header: 'Evidence files', key: 'evidence_count', width: 9 }, { header: 'Legal ref', key: 'legal_ref', width: 45 }, { header: 'Flag', key: 'flag_s', width: 22 }, { header: 'Notes', key: 'notes', width: 30 },
  ], inst.map((i) => ({ ...i, flag_s: i.missing_facts?.length ? `Site fact needed: ${i.missing_facts.join(', ')}` : i.flag === 'verify' ? 'VERIFY' : i.flag })));
  wsI.eachRow((row, n) => { if (n > 1) { const s = String(row.getCell(10).value); if (STATUS_FILL[s]) row.getCell(10).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: STATUS_FILL[s] } }; } });

  sheet(wb, 'Action register', [
    { header: 'ID', key: 'id', width: 6 }, { header: 'Site', key: 'site_id', width: 6 }, { header: 'Source', key: 'source', width: 10 }, { header: 'Source ref', key: 'source_ref', width: 14 },
    { header: 'Title', key: 'title', width: 55 }, { header: 'Priority', key: 'priority', width: 9 }, { header: 'Status', key: 'status', width: 11 }, { header: 'Assignee', key: 'assignee_name', width: 24 },
    { header: 'Due', key: 'due_date', width: 12 }, { header: 'Created', key: 'created_on', width: 12 }, { header: 'Root cause', key: 'root_cause', width: 30 }, { header: 'Closure evidence', key: 'closure_evidence', width: 30 },
    { header: 'Verified on', key: 'verified_on', width: 20 }, { header: 'Repeat of', key: 'repeat_of_action_id', width: 9 },
  ], listActions(db, ctx, { site: f.site }));

  const grid = yearGrid(db, ctx, f);
  const wsG = sheet(wb, 'Annual schedule grid', [
    { header: 'Task ID', key: 'template_id', width: 9 }, { header: 'Task', key: 'title', width: 55 }, { header: 'Freq', key: 'frequency', width: 6 },
    ...grid.months.map((m) => ({ header: m, key: m, width: 11 })),
  ], grid.rows.map((r) => ({ ...r, ...Object.fromEntries(grid.months.map((m) => [m, r.cells[m] ? `${r.cells[m].status}${r.cells[m].count > 1 ? ` (${r.cells[m].count})` : ''}` : ''])) })));
  wsG.eachRow((row, n) => {
    if (n === 1) return;
    for (let c = 4; c < 4 + grid.months.length; c++) {
      const s = String(row.getCell(c).value ?? '').replace(/ \(\d+\)$/, '');
      if (STATUS_FILL[s]) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: STATUS_FILL[s] } };
    }
  });

  const ids = new Set(inst.map((i) => i.id));
  const ev = (db.prepare(`SELECT e.*, i.site_id, i.template_id, u.name AS uploaded_by_name FROM evidence e LEFT JOIN task_instance i ON i.id = e.task_instance_id
     JOIN app_user u ON u.id = e.uploaded_by ORDER BY e.id`).all() as any[]).filter((e) => !e.task_instance_id || ids.has(e.task_instance_id));
  sheet(wb, 'Evidence index', [
    { header: 'Evidence', key: 'id', width: 8 }, { header: 'Task instance', key: 'task_instance_id', width: 10 }, { header: 'Action', key: 'action_id', width: 8 }, { header: 'Site', key: 'site_id', width: 6 },
    { header: 'Task ID', key: 'template_id', width: 9 }, { header: 'File', key: 'file_name', width: 35 }, { header: 'Type', key: 'type', width: 11 }, { header: 'Uploaded by', key: 'uploaded_by_name', width: 22 },
    { header: 'Uploaded on', key: 'uploaded_on', width: 22 }, { header: 'Captured on', key: 'captured_on', width: 22 }, { header: 'Expires', key: 'expires_on', width: 12 }, { header: 'Asset / serial', key: 'serial_or_asset_ref', width: 16 },
    { header: 'SHA-256', key: 'sha256', width: 20 }, { header: 'Scan', key: 'scan_status', width: 11 }, { header: 'Superseded', key: 'superseded', width: 9 }, { header: 'Locked', key: 'locked', width: 8 },
  ], ev);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

const h = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Report in the example's layout: title block, actions summary, sections with answers/photos, sign-off. */
export function inspectionHtml(db: DB, ctx: Ctx, id: number, photoUrl: (evidenceId: number) => string = (e) => `/api/evidence/${e}/file`) {
  const r = getInspection(db, ctx, id);
  const photos = db.prepare('SELECT e.id, e.question_id FROM evidence e JOIN inspection_question q ON q.id = e.question_id WHERE q.inspection_id = ? AND e.superseded = 0 AND e.type = \'photo\'').all(id) as any[];
  const signer = r.signed_off_by ? (db.prepare('SELECT name FROM app_user WHERE id = ?').get(r.signed_off_by) as any)?.name : '';
  const o = r.score.overall;
  const actionsByQ = new Map<string, any[]>();
  for (const a of r.actions) actionsByQ.set(a.question_code, [...(actionsByQ.get(a.question_code) ?? []), a]);
  const actionLine = (a: any) => `<div class="action ${a.priority.toLowerCase()}">${h(a.status)} | Priority: ${h(a.priority)} | Due: ${h(a.due_date)} | Owner: ${h(a.assignee_name)} | Created by: ${h(a.created_by_name)}${a.repeat_of_action_id ? ' | <b>REPEAT FINDING</b>' : ''}<br>${h(a.title)}</div>`;
  const sectionScore = new Map(r.score.sections.map((s: any) => [s.id, s]));
  let lastGroup = '';
  let body = '';
  let lastSection = '';
  for (const q of r.questions) {
    if (q.section_group !== lastGroup) {
      const g = r.score.groups.find((x: any) => x.group === q.section_group)!;
      body += `<h2>${h(q.section_group)} <span class="sc">${g.actions ? `${g.actions} action(s), ` : ''}${formatScore(g)}</span></h2>`;
      lastGroup = q.section_group;
    }
    if (q.section_id !== lastSection) {
      const s: any = sectionScore.get(q.section_id);
      body += `<h3>${h(q.section_id)}. ${h(q.section_title)} <span class="sc">${formatScore(s)}</span></h3>`;
      lastSection = q.section_id;
    }
    const ph = photos.filter((p) => p.question_id === q.id).map((p) => `<img src="${h(photoUrl(p.id))}">`).join('');
    const ans = q.kind === 'question' ? (q.answer ?? '<i>Unanswered</i>') : '';
    const yesWithAction = q.answer === 'Yes' && q.action_count > 0 ? ' <span class="ywa">Yes with action</span>' : '';
    body += `<div class="q"><span class="code">${h(q.code)}</span> ${h(q.text)}<span class="ans ${h(String(q.answer).replace('/', ''))}">${ans}${yesWithAction}</span>
      ${q.comment ? `<div class="cm">${h(q.comment)}</div>` : ''}${q.scored ? '' : '<div class="cm">(not scored)</div>'}${ph ? `<div class="ph">${ph}</div>` : ''}
      ${(actionsByQ.get(q.code) ?? []).map(actionLine).join('')}</div>`;
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${h(r.doc_no)}</title><style>
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:${BRAND.font};font-size:11px;color:#1a1819;margin:24px}.brandbar{background:${BRAND.charcoal};border-bottom:3px solid ${BRAND.red};padding:10px 14px;margin:0 0 14px;display:flex;align-items:center;justify-content:space-between}.brandbar img{height:34px}.brandbar span{color:#ddd;font-weight:600;font-size:11px;letter-spacing:.4px;text-transform:uppercase}h1{font-size:18px;margin:0 0 6px}
  table.tb{border-collapse:collapse;width:100%;margin:8px 0 16px}table.tb td{border:1px solid #ccd;padding:4px 6px}table.tb td:first-child{width:28%;background:#f9f9f9;font-weight:600}
  h2{font-size:14px;background:${BRAND.charcoal};border-left:4px solid ${BRAND.red};color:#fff;padding:5px 8px;margin:18px 0 6px}h3{font-size:12px;border-bottom:1px solid #ccd;padding-bottom:2px;margin:12px 0 4px}
  .sc{float:right;font-weight:normal}.q{padding:4px 0;border-bottom:1px dotted #dde;page-break-inside:avoid}.code{font-weight:600;margin-right:4px}
  .ans{float:right;font-weight:600}.ans.No{color:#b00020}.ans.Yes{color:#17663a}.ywa{background:#ffe08a;color:#5a4300;padding:0 4px;border-radius:3px;margin-left:4px;font-weight:600}
  .cm{color:#555;margin:2px 0 0 16px}.action{margin:4px 0 2px 16px;padding:4px 6px;border-left:3px solid #999;background:#fafafa}.action.high,.action.critical{border-color:#b00020}.action.medium{border-color:#d08700}
  .ph img{height:70px;margin:3px}.flag{color:#b00020}.sign td{height:28px}
  </style></head><body>
  <div class="brandbar"><img src="${LOGO_DATA_URL}" alt="Aletek"><span>${r.template === 'hse_audit' ? 'HSE' : 'Fire Safety'} Compliance</span></div>
  <h1>${h(r.title)}</h1>
  <table class="tb">
   <tr><td>Score</td><td>${formatScore(o)} &nbsp; | &nbsp; Flagged items ${o.flagged} &nbsp; | &nbsp; Actions ${r.actions.length} &nbsp; | &nbsp; Yes with action ${o.yes_with_action}${o.unanswered ? ` &nbsp; | &nbsp; <span class="flag">Unanswered ${o.unanswered}</span>` : ''}</td></tr>
   <tr><td>Audit title</td><td>${h(r.title)}</td></tr><tr><td>Document No.</td><td>${h(r.doc_no)}</td></tr>
   <tr><td>Client / Site</td><td>${h(r.site_name)} (${h(r.site_id)}, ${h(r.jurisdiction)})</td></tr><tr><td>Conducted on</td><td>${h(r.conducted_on)}</td></tr>
   <tr><td>Prepared by</td><td>${h(r.prepared_by_name)}</td></tr><tr><td>Location</td><td>${h(r.location)}</td></tr><tr><td>Personnel</td><td>${h(r.personnel)}</td></tr>
   <tr><td>Status</td><td>${h(r.status)}</td></tr>
  </table>
  <h2>Actions <span class="sc">${r.actions.length} action(s)</span></h2>
  ${r.actions.map((a: any) => `<div class="q"><span class="code">${h(a.question_code)}</span> ${h(r.questions.find((q: any) => q.code === a.question_code)?.text)}${actionLine(a)}</div>`).join('') || '<p>No actions.</p>'}
  <h2>Audit <span class="sc">${formatScore(o)}</span></h2>${body}
  <h2>Sign off</h2><table class="tb sign"><tr><td>On site representative</td><td>${h(r.site_rep_name)}</td></tr><tr><td>Auditor</td><td>${h(r.prepared_by_name)} ${r.signed_off_on ? `– signed ${h(r.signed_off_on.slice(0, 16).replace('T', ' '))} UTC by ${h(signer)}` : ''}</td></tr></table>
  <p style="color:#777">Generated ${todayISO()} by Aletek Compliance. Score rule: Yes ÷ (Yes + No), N/A excluded; unanswered scored questions count against the score.</p>
  </body></html>`;
}

