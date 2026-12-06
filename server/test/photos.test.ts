// Acceptance 13 (server side): photos on every inspection question, taken on a phone or tablet.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb, ctxFor, HSEQ, BDG_LEAD, memStorage, file } from './helpers.js';
import { createInspection, getInspection, answerQuestion, completeInspection } from '../src/inspections.js';
import { addEvidence, withdrawEvidence } from '../src/evidence.js';
import type { DB } from '../src/db.js';

let db: DB;
beforeEach(() => { db = freshDb(); });

describe('inspection photos', () => {
  it('several photos per question; listed with the question; capture time kept when the phone resized the photo', async () => {
    const hseq = ctxFor(db, HSEQ);
    const insp = createInspection(db, hseq, { site_id: 'BDG', template: 'fire_audit' });
    const q = getInspection(db, hseq, insp.id).questions.find((x: any) => x.kind === 'question');
    const st = memStorage();
    await addEvidence(db, st, hseq, { question_id: q.id }, file('IMG_0001.jpg'), { type: 'photo', client_captured_on: '2026-12-06T01:02:03.000Z', client_last_modified: '2026-12-06T05:00:00.000Z' });
    await addEvidence(db, st, ctxFor(db, BDG_LEAD), { question_id: q.id }, file('IMG_0002.jpg'), { type: 'photo', client_last_modified: '2026-12-06T05:00:00.000Z' });
    const photos = getInspection(db, hseq, insp.id).questions.find((x: any) => x.id === q.id).photos;
    expect(photos.map((p: any) => p.file_name)).toEqual(['IMG_0001.jpg', 'IMG_0002.jpg']);
    expect(photos[0].captured_on).toBe('2026-12-06T01:02:03.000Z'); // EXIF time read on the device beats file time
    expect(photos[1].captured_on).toBe('2026-12-06T05:00:00.000Z');
  });
  it('photos can be removed until sign-off, then they are locked', async () => {
    const hseq = ctxFor(db, HSEQ);
    const insp = createInspection(db, hseq, { site_id: 'BDG', template: 'fire_audit' });
    const qs = getInspection(db, hseq, insp.id).questions.filter((x: any) => x.kind === 'question');
    const st = memStorage();
    const a = await addEvidence(db, st, hseq, { question_id: qs[0].id }, file('a.jpg'), { type: 'photo' }) as any;
    const b = await addEvidence(db, st, hseq, { question_id: qs[0].id }, file('b.jpg'), { type: 'photo' }) as any;
    withdrawEvidence(db, hseq, a.id);
    expect(getInspection(db, hseq, insp.id).questions.find((x: any) => x.id === qs[0].id).photos.map((p: any) => p.id)).toEqual([b.id]);
    for (const q of qs) answerQuestion(db, hseq, q.id, { answer: 'Yes' });
    completeInspection(db, hseq, insp.id, {});
    expect(() => withdrawEvidence(db, hseq, b.id)).toThrow(/signed off/);
    await expect(addEvidence(db, st, hseq, { question_id: qs[1].id }, file('c.jpg'), { type: 'photo' })).rejects.toThrow(/complete/);
  });
});
