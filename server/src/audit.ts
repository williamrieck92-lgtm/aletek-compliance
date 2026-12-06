import type { DB } from './db.js';

/** Append-only audit trail. Every mutating service call writes one row. */
export function audit(db: DB, userId: number | null, entity: string, entityId: string | number, change: unknown) {
  db.prepare('INSERT INTO audit_log(user_id, entity, entity_id, change, timestamp) VALUES (?, ?, ?, ?, ?)').run(
    userId,
    entity,
    String(entityId),
    JSON.stringify(change),
    new Date().toISOString(),
  );
}
