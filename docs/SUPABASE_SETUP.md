# Cloud sync setup (Supabase, free tier) – about 10 minutes, once

Do this on a PC or iPad in a normal browser.

1. **Create the project.** Go to supabase.com → Start your project → sign up (GitHub sign-in is fine). New project:
   - Name: `aletek-compliance`
   - Database password: generate one and keep it in your password manager (the app doesn't use it)
   - Region: **Sydney (ap-southeast-2)** so the records stay in Australia
   - Plan: Free
2. **Create the tables and storage.** Left menu → **SQL Editor** → New query → paste all of `docs/supabase-setup.sql` → **Run**. It should say "Success. No rows returned".
3. **Turn off public sign-ups** so nobody else can make an account: Authentication → Sign In / Providers (or Settings) → **Allow new users to sign up: off**.
4. **Create your login.** Authentication → Users → **Add user** → Create new user → your email and a strong password → tick **Auto Confirm User** → Create.
5. **(Done for this app: the project URL and publishable key are built in, see `web/src/cloud-config.ts`.) For another project, copy two values** from Project Settings → **API** (or the Connect button):
   - Project URL (`https://xxxx.supabase.co`)
   - `anon` / publishable key (the long public one – **not** the `service_role` secret key)
6. **Connect your main device first** (the one with your records): app → Backup → Cloud sync → paste URL and key, your email and password → Connect. The header shows **☁ Synced** when it's done.
7. **Each other device:** install the app from the link, and on the first screen use **Using cloud sync on another device?** with the same details. On a device that already has records, connect from Backup → Cloud sync instead; it will ask which copy to keep.

## How it behaves

- Each device keeps a full copy and works offline. It syncs when you open the app, about 10 seconds after a change, when you switch away, and every minute while changes are waiting.
- If two devices change things before syncing, the app asks which copy to keep. Nothing is merged; the other copy stays in the cloud as a recovery point (Backup → Cloud sync → Recovery points, last 10 versions).
- Photos upload once and download to other devices after a sync, so they're there offline.

## Free tier limits to know

- 500 MB database (the app's data is about 1–2 MB) and **1 GB file storage**: roughly 1,500–2,500 photos at the app's photo size. Supabase emails you as you approach the limit; Pro is US$25/month.
- **A free project pauses after 7 days with no activity.** Normal use keeps it awake. If it pauses, the app keeps working on each device and shows "Sync problem"; open supabase.com → your project → **Restore**, and syncing carries on.
- Keep making an occasional backup file too (Backup → Make backup). The cloud copy is not a substitute for an off-site backup you control.
