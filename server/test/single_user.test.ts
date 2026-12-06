// Single-user mode: the on-device build (one person, no login) on an iPad/iPhone.
import { describe, it, expect } from 'vitest';
import { freshDb, ctxFor, HSEQ, userId } from './helpers.js';
import { setSetting } from '../src/db.js';
import { createAction, updateAction } from '../src/actions.js';

describe('Single-user mode', () => {
  it('owner cannot verify their own action unless single-user mode is on; self-verification is logged', () => {
    const db = freshDb();
    const me = ctxFor(db, HSEQ);
    const mk = () => {
      const a = createAction(db, me, { site_id: 'BDG', source: 'incident', title: 'Spill kit empty', priority: 'Low', assignee: userId(db, HSEQ) });
      updateAction(db, me, a.id, { status: 'Done', closure_evidence: 'Restocked, photo on file' });
      return a.id;
    };
    const first = mk();
    expect(() => updateAction(db, me, first, { status: 'Verified' })).toThrow(/someone other than the assignee/);
    setSetting(db, 'single_user', true);
    const second = mk();
    expect(updateAction(db, me, second, { status: 'Verified' }).status).toBe('Verified');
    const log = db.prepare("SELECT change FROM audit_log WHERE entity = 'action' AND entity_id = ?").all(String(second)) as { change: string }[];
    expect(log.some((r) => JSON.parse(r.change).self_verified === true)).toBe(true);
  });
});
