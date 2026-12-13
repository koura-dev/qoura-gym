-- Qoura cloud schema. Run once in Supabase: SQL Editor -> New query -> Run.
-- One account = one gym. Every row is private to the account that created it.

create sequence if not exists public.qoura_change_seq;

create table if not exists public.records (
  owner_id   uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text        not null check (kind in ('gym','membershipPlans','members','subscriptions','freezePeriods','payments','expenses','attendance')),
  id         text        not null,
  data       jsonb       not null,
  updated_at timestamptz not null,
  server_seq bigint      not null default 0,
  primary key (owner_id, kind, id)
);

create index if not exists records_owner_seq on public.records (owner_id, server_seq);

-- Orders changes for incremental download and ignores stale writes (newest edit wins).
create or replace function public.qoura_stamp_record() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;
  end if;
  -- Serialise writers of one account so sequence numbers commit in order.
  perform pg_advisory_xact_lock(hashtext(new.owner_id::text));
  new.server_seq := nextval('public.qoura_change_seq');
  return new;
end $$;

-- Only the trigger runs this; nobody needs to call it through the API.
revoke all on function public.qoura_stamp_record() from public, anon, authenticated;

drop trigger if exists qoura_stamp_record on public.records;
create trigger qoura_stamp_record before insert or update on public.records
  for each row execute function public.qoura_stamp_record();

alter table public.records enable row level security;

drop policy if exists records_select_own on public.records;
drop policy if exists records_insert_own on public.records;
drop policy if exists records_update_own on public.records;
create policy records_select_own on public.records for select to authenticated using (owner_id = auth.uid());
create policy records_insert_own on public.records for insert to authenticated with check (owner_id = auth.uid());
create policy records_update_own on public.records for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

revoke all on public.records from anon, authenticated;
grant select, insert, update on public.records to authenticated;

-- In-app account deletion (required by app stores). Removes the user and all their rows.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
