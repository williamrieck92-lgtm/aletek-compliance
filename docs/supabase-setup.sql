-- Aletek Compliance – cloud sync. Run once in Supabase: SQL Editor → New query → paste → Run.
-- Creates one row per user holding the current version, and a private Storage bucket for the
-- database copies and photos. Row-level security: each signed-in user sees only their own data.

create table if not exists public.sync_state (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  version    bigint not null,
  updated_at timestamptz not null default now(),
  device     text,
  db_path    text not null
);
alter table public.sync_state enable row level security;
-- Newer projects don't grant table access to API roles by default: signed-in users only (never anon).
revoke all on public.sync_state from anon;
grant select, insert, update on public.sync_state to authenticated;

drop policy if exists "sync_state own select" on public.sync_state;
drop policy if exists "sync_state own insert" on public.sync_state;
drop policy if exists "sync_state own update" on public.sync_state;
create policy "sync_state own select" on public.sync_state for select to authenticated using (auth.uid() = user_id);
create policy "sync_state own insert" on public.sync_state for insert to authenticated with check (auth.uid() = user_id);
create policy "sync_state own update" on public.sync_state for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit)
values ('sync', 'sync', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "sync files own read"   on storage.objects;
drop policy if exists "sync files own insert" on storage.objects;
drop policy if exists "sync files own update" on storage.objects;
drop policy if exists "sync files own delete" on storage.objects;
create policy "sync files own read"   on storage.objects for select to authenticated using (bucket_id = 'sync' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "sync files own insert" on storage.objects for insert to authenticated with check (bucket_id = 'sync' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "sync files own update" on storage.objects for update to authenticated using (bucket_id = 'sync' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "sync files own delete" on storage.objects for delete to authenticated using (bucket_id = 'sync' and (storage.foldername(name))[1] = auth.uid()::text);
