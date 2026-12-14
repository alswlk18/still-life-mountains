-- Still, Life — Supabase schema
-- Run once in the Supabase dashboard: SQL Editor > New query > paste all of this > Run.
-- Safe to run again: every statement is idempotent.

-- 1. Tables ---------------------------------------------------------------

-- One row per state change (kept 7 days; the host deletes older rows when it connects).
create table if not exists public.lamp_events (
  id          bigint generated always as identity primary key,
  state       text not null check (state in ('IDLE', 'ACTIVE', 'RETURNING', 'OFF')),
  created_at  timestamptz not null default now()
);
create index if not exists lamp_events_created_at_idx on public.lamp_events (created_at);

-- Exactly one row (id = 1), updated in place.
create table if not exists public.lamp_status (
  id          int primary key check (id = 1),
  state       text not null check (state in ('IDLE', 'ACTIVE', 'RETURNING', 'OFF')),
  changed_at  timestamptz not null default now(),   -- when the state last changed
  seen_at     timestamptz not null default now()    -- last sign of life from the host
);

insert into public.lamp_status (id, state, changed_at, seen_at)
values (1, 'IDLE', now(), now() - interval '1 day')   -- starts out as "away" until a host shows up
on conflict (id) do nothing;

-- 2. The server stamps the times, so a visitor's clock never matters ------------

create or replace function public.lamp_status_stamp()
returns trigger
language plpgsql
as $$
begin
  new.seen_at := now();
  if tg_op = 'INSERT' or new.state is distinct from old.state then
    new.changed_at := now();
  else
    new.changed_at := old.changed_at;
  end if;
  return new;
end;
$$;

drop trigger if exists lamp_status_stamp on public.lamp_status;
create trigger lamp_status_stamp
  before insert or update on public.lamp_status
  for each row execute function public.lamp_status_stamp();

-- Lets a browser measure how far its clock is from the server's.
create or replace function public.server_now()
returns timestamptz
language sql
stable
as $$ select now() $$;

-- 3. Row level security: anyone may read; writes only where the site needs them ----
-- (School-project level of security: the anon key is public, so anyone with it can write
--  these two tables. Nothing else is reachable.)

alter table public.lamp_events enable row level security;
alter table public.lamp_status enable row level security;

drop policy if exists "anon can read events" on public.lamp_events;
create policy "anon can read events" on public.lamp_events
  for select to anon using (true);

drop policy if exists "anon can add events" on public.lamp_events;
create policy "anon can add events" on public.lamp_events
  for insert to anon with check (state in ('IDLE', 'ACTIVE', 'RETURNING', 'OFF'));

drop policy if exists "anon can delete old events" on public.lamp_events;
create policy "anon can delete old events" on public.lamp_events
  for delete to anon using (created_at < now() - interval '7 days');

drop policy if exists "anon can read status" on public.lamp_status;
create policy "anon can read status" on public.lamp_status
  for select to anon using (true);

drop policy if exists "anon can update status" on public.lamp_status;
create policy "anon can update status" on public.lamp_status
  for update to anon using (id = 1) with check (id = 1 and state in ('IDLE', 'ACTIVE', 'RETURNING', 'OFF'));

grant select, insert, delete on public.lamp_events to anon;
grant select, update on public.lamp_status to anon;
grant execute on function public.server_now() to anon;

-- 4. Realtime: let the site subscribe to both tables ----------------------------

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lamp_events') then
    alter publication supabase_realtime add table public.lamp_events;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lamp_status') then
    alter publication supabase_realtime add table public.lamp_status;
  end if;
end
$$;

-- 5. Lamp colour: the mountain a visitor picked last (added 2026-12-14) ------------
-- Run this block once more in the SQL Editor after pulling this change. It is idempotent.
-- A separate table from lamp_status on purpose: lamp_status_stamp() sets seen_at on every update,
-- so a visitor's click there would look like a sign of life from the host.
-- The host page turns this value into a colour and sends it to the Arduino over serial.

create table if not exists public.lamp_mountain (
  id        int primary key check (id = 1),
  mountain  text check (mountain in ('jirisan', 'hallasan', 'seoraksan', 'bukhansan'))   -- null = default warm colour
);
insert into public.lamp_mountain (id, mountain) values (1, null) on conflict (id) do nothing;

alter table public.lamp_mountain enable row level security;

drop policy if exists "anon can read mountain" on public.lamp_mountain;
create policy "anon can read mountain" on public.lamp_mountain
  for select to anon using (true);

drop policy if exists "anon can update mountain" on public.lamp_mountain;
create policy "anon can update mountain" on public.lamp_mountain
  for update to anon using (id = 1)
  with check (id = 1 and (mountain is null or mountain in ('jirisan', 'hallasan', 'seoraksan', 'bukhansan')));   -- null = back to the default colour (the picker)

grant select, update on public.lamp_mountain to anon;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lamp_mountain') then
    alter publication supabase_realtime add table public.lamp_mountain;
  end if;
end
$$;

-- 6. Lamp power: Enter lights the lamp, going back Home switches it off (added 2026-12-14) ----
-- Run this block in the SQL Editor (idempotent; it also re-creates the section 5 policy so that mountain = null is allowed).
-- The host page reads it and sends "P 1" / "P 0" to the Arduino. A separate table, for the same reason as lamp_mountain.

create table if not exists public.lamp_power (
  id   int primary key check (id = 1),
  lit  boolean not null default false
);
insert into public.lamp_power (id, lit) values (1, false) on conflict (id) do nothing;

alter table public.lamp_power enable row level security;

drop policy if exists "anon can read power" on public.lamp_power;
create policy "anon can read power" on public.lamp_power
  for select to anon using (true);

drop policy if exists "anon can update power" on public.lamp_power;
create policy "anon can update power" on public.lamp_power
  for update to anon using (id = 1) with check (id = 1);

grant select, update on public.lamp_power to anon;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lamp_power') then
    alter publication supabase_realtime add table public.lamp_power;
  end if;
end
$$;
