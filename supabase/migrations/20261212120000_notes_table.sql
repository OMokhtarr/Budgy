-- Budgy notes: one per day, the user's own text, synced like the other records.
--
-- Same shape and rules as the tables in 20261103114647_sync_tables.sql: each record's fields in `data`,
-- "last edit wins" on updated_at, soft deletes, and each user sees only their own rows.

create table public.notes (like public.accounts including defaults including constraints);
alter table public.notes add primary key (user_id, id);
alter table public.notes
  add foreign key (user_id) references auth.users (id) on delete cascade;

create trigger stamp_and_keep_newest before insert or update on public.notes
  for each row execute function private.stamp_and_keep_newest();

-- Pull: "my rows changed since X".
create index notes_user_changes_idx on public.notes (user_id, server_updated_at);

-- Row-level security: each user sees and writes only their own rows.
alter table public.notes enable row level security;
-- SELECT is also needed for UPDATE (and so for upserts) to find the row at all.
create policy "Users read their own rows" on public.notes for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users add their own rows" on public.notes for insert to authenticated
  with check ((select auth.uid()) = user_id);
-- WITH CHECK too, so a row can't be handed over to another user.
create policy "Users change their own rows" on public.notes for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
-- No DELETE policy on purpose: devices soft-delete (deleted_at).

-- Data API access: new tables aren't exposed automatically, and the anonymous role gets nothing.
revoke all on public.notes from anon, authenticated;
grant select, insert, update on public.notes to authenticated;
