import cron from 'node-cron';
import { openDb } from './db-node.js';
import { seedAll } from './seed.js';
import { createApp } from './app.js';
import { generateForSite } from './schedule.js';
import { applyDataUpdates } from './data-updates.js';
import { scanNotifications, sendDigests, transportFromEnv, weeklySummary } from './notifications.js';
import { todayISO } from './dates.js';

const db = openDb();
const n = (db.prepare('SELECT COUNT(*) AS n FROM task_template').get() as { n: number }).n;
if (n === 0) {
  console.log('First run: loading seed data', seedAll(db));
  for (const { id } of db.prepare('SELECT id FROM site WHERE active = 1').all() as { id: string }[]) generateForSite(db, id);
}
const updated = applyDataUpdates(db);
if (updated.length) console.log('Data updates applied:', updated.join(', '));
const transport = transportFromEnv();
const app = createApp(db, { transport });
const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => console.log(`Aletek Compliance API on http://localhost:${port} (auth=${process.env.AUTH_MODE ?? 'dev'}, mail=${transport.name})`));

// Nightly: roll the 12-month horizon forward and scan for notification events (02:15 UTC).
cron.schedule('15 2 * * *', () => {
  for (const { id } of db.prepare('SELECT id FROM site WHERE active = 1').all() as { id: string }[]) generateForSite(db, id);
  scanNotifications(db);
  if (new Date().getUTCDay() === 1) weeklySummary(db, todayISO());
});
// Hourly: send each user's digest when it is 07:00 in their site's time zone (quiet hours otherwise).
cron.schedule('5 * * * *', () => { sendDigests(db, transport).catch((e) => console.error('digest failed', e)); });
