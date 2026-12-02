-- tymple Sunday School: child profiles, consent, rewards and progress  (migration 001, DRAFT FOR REVIEW)
-- Project: bpjztxikenfapnfwgoee. Run in Supabase › SQL Editor as one script.
--
-- ADDITIVE ONLY: creates new tables, one view and functions with the prefix "sunday_". It does not alter or drop any
-- existing table (profiles, halos, halo_milestones, sunday_events …), so adult tymple behaviour is untouched.
-- Rollback: 001_rollback.sql removes exactly what this file creates.
--
-- Design rules
--  • A child is identified by an immutable UUID (sunday_children.id), never by name. Renames never touch progress.
--  • Every row belongs to a family through parent_id = auth.users.id; Row Level Security enforces that server-side.
--  • Points and stickers can only be granted through sunday_grant_reward(), which reads the amounts from
--    sunday_reward_catalog (not from the browser) and grants each reward at most once per child.
--  • Consent is only ever set through sunday_give_consent() (self-serve methods, checked server-side) or by the
--    service role (vendor / manual methods). Which methods are allowed is configured in sunday_consent_methods.

begin;

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------ parental consent: configurable methods
-- Which verification methods are switched on is DATA, not code: change it here (or in the Table Editor) without
-- rebuilding sign-in. self_serve = the parent can complete it inside one onboarding session through
-- sunday_give_consent(); otherwise a trusted server process (vendor webhook / admin) sets the record to verified.
create table if not exists public.sunday_consent_methods (
  method        text primary key,
  enabled       boolean not null default false,
  self_serve    boolean not null default false,
  label         text not null,
  basis         text not null,         -- where it comes from in 16 CFR 312.5(b)(2)
  requires_no_disclosure boolean not null default false,  -- Email Plus / Text Plus: only if children's data isn't disclosed
  followup      text                   -- the additional step the server must perform
);
insert into public.sunday_consent_methods (method, enabled, self_serve, label, basis, requires_no_disclosure, followup) values
  ('email_plus', false, true,  'Email Plus',  '312.5(b)(2)(viii)', true, 'confirmatory email with revocation notice'),
  ('text_plus',  false, true,  'Text Plus',   '312.5(b)(2)(ix)',   true, 'confirmatory text with revocation notice'),
  ('payment',    false, false, 'Card check',  '312.5(b)(2)(ii)',   false, 'vendor webhook marks verified'),
  ('id_check',   false, false, 'ID check',    '312.5(b)(2)(v)',    false, 'vendor webhook marks verified'),
  ('manual',     false, false, 'Approved by tymple staff', 'internal review', false, 'admin marks verified')
on conflict (method) do nothing;
-- NOTE: every method starts DISABLED. Turn one on only after the legal review (see PLAN.md §4):
--   update public.sunday_consent_methods set enabled = true where method = 'email_plus';
alter table public.sunday_consent_methods enable row level security;
create policy "consent methods: signed-in read" on public.sunday_consent_methods for select using (auth.role() = 'authenticated');

create table if not exists public.sunday_parent_consent (
  parent_id      uuid primary key references auth.users(id) on delete cascade,
  status         text not null default 'pending' check (status in ('pending', 'verified', 'revoked')),
  method         text references public.sunday_consent_methods(method),
  notice_version text not null,             -- which parental notice the parent read and accepted
  evidence       jsonb not null default '{}'::jsonb,   -- e.g. verified email + sign-in time; never card or ID data
  revoke_token   uuid not null default gen_random_uuid(),  -- for the "revoke" link in the confirmation message
  requested_at   timestamptz not null default now(),
  verified_at    timestamptz,
  confirmation_sent_at timestamptz,
  revoked_at     timestamptz,
  updated_at     timestamptz not null default now()
);
alter table public.sunday_parent_consent enable row level security;
-- parents can read their own record; all writes go through the functions below (or the service role)
create policy "consent: parent reads own" on public.sunday_parent_consent
  for select using (parent_id = auth.uid());

-- messages the server must send (confirmatory email / text). Sent by an Edge Function with the service role.
create table if not exists public.sunday_consent_outbox (
  id          bigint generated always as identity primary key,
  parent_id   uuid not null references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('confirm_email', 'confirm_text', 'revoked_email')),
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  error       text
);
alter table public.sunday_consent_outbox enable row level security;   -- no policies: service role only

create or replace function public.sunday_has_consent(p uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.sunday_parent_consent c where c.parent_id = p and c.status = 'verified');
$$;

-- One-session consent for self-serve methods (Email Plus today). The parent is already signed in by magic link,
-- which proves control of the email address; they confirm they're an adult, read the notice, and consent here.
-- The record becomes "verified" immediately and a confirmatory message (with a revoke link) is queued.
create or replace function public.sunday_give_consent(p_method text, p_notice_version text, p_birth_year int)
returns text language plpgsql security definer set search_path = public as $$
declare
  m public.sunday_consent_methods%rowtype;
  signed_in_at bigint;
  em text := auth.jwt()->>'email';
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if p_birth_year is null or extract(year from now())::int - p_birth_year < 18 then
    raise exception 'a parent or guardian must set up child profiles' using errcode = '42501';
  end if;
  select * into m from public.sunday_consent_methods where method = p_method and enabled;
  if not found then raise exception 'consent method not available' using errcode = '42501'; end if;
  if not m.self_serve then
    -- vendor / manual methods: record the request; a trusted server process verifies it later
    insert into public.sunday_parent_consent (parent_id, status, method, notice_version)
    values (auth.uid(), 'pending', m.method, p_notice_version)
    on conflict (parent_id) do update set status = 'pending', method = excluded.method,
      notice_version = excluded.notice_version, updated_at = now(), revoked_at = null;
    return 'pending';
  end if;
  if m.method = 'email_plus' then
    -- the email must have been proven in this session by a magic link / OTP within the last 30 minutes
    select max((a->>'timestamp')::bigint) into signed_in_at
    from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) a
    where a->>'method' in ('otp', 'magiclink');
    if em is null or signed_in_at is null or signed_in_at < extract(epoch from now()) - 30 * 60 then
      raise exception 'please sign in again from the email link' using errcode = '42501';
    end if;
  else
    -- text_plus needs a verified phone number first (Supabase phone OTP); not wired up yet
    raise exception 'method not wired up yet' using errcode = '42501';
  end if;
  insert into public.sunday_parent_consent (parent_id, status, method, notice_version, evidence, verified_at)
  values (auth.uid(), 'verified', m.method, p_notice_version,
          jsonb_build_object('email', em, 'signed_in_at', signed_in_at, 'birth_year_checked', true), now())
  on conflict (parent_id) do update set status = 'verified', method = excluded.method,
    notice_version = excluded.notice_version, evidence = excluded.evidence, verified_at = now(),
    revoked_at = null, revoke_token = gen_random_uuid(), updated_at = now();
  insert into public.sunday_consent_outbox (parent_id, kind, payload)
  values (auth.uid(), 'confirm_email', jsonb_build_object('email', em, 'notice_version', p_notice_version));
  return 'verified';
end $$;
revoke all on function public.sunday_give_consent(text, text, int) from public, anon;
grant execute on function public.sunday_give_consent(text, text, int) to authenticated;

-- A signed-in parent withdraws consent (the emailed revoke link calls an Edge Function that does the same by token).
create or replace function public.sunday_revoke_consent()
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.sunday_parent_consent set status = 'revoked', revoked_at = now(), updated_at = now()
  where parent_id = auth.uid();
end $$;
revoke all on function public.sunday_revoke_consent() from public, anon;
grant execute on function public.sunday_revoke_consent() to authenticated;

-- ------------------------------------------------------------------ child profiles
create table if not exists public.sunday_children (
  id              uuid primary key default gen_random_uuid(),
  parent_id       uuid not null references auth.users(id) on delete cascade,
  nickname        text not null check (char_length(btrim(nickname)) between 1 and 24),
  age             smallint check (age between 2 and 14),          -- optional; leave null unless needed
  avatar          jsonb not null default '{}'::jsonb,              -- selected asset IDs only (see PLAN.md)
  avatar_version  smallint not null default 1,
  created_at      timestamptz not null default now(),
  last_active_at  timestamptz not null default now()
);
create index if not exists sunday_children_parent_idx on public.sunday_children(parent_id);
alter table public.sunday_children enable row level security;

create policy "children: family reads" on public.sunday_children
  for select using (parent_id = auth.uid());
-- a child profile can only be created once the parent's consent is verified
create policy "children: create after consent" on public.sunday_children
  for insert with check (parent_id = auth.uid() and public.sunday_has_consent(auth.uid()));
-- rename / avatar edits; parent_id can never be changed to another family
create policy "children: family edits" on public.sunday_children
  for update using (parent_id = auth.uid()) with check (parent_id = auth.uid());
-- no direct DELETE policy: deletion goes through sunday_delete_child(), which requires a recent sign-in

-- ------------------------------------------------------------------ reward catalog (server-side source of truth)
create table if not exists public.sunday_reward_catalog (
  reward_key  text primary key,          -- the award event, e.g. 'chicago_first_complete'
  points      smallint not null default 0 check (points >= 0),
  sticker_id  text,                      -- null when the reward has no sticker
  active      boolean not null default true,
  note        text
);
alter table public.sunday_reward_catalog enable row level security;
create policy "catalog: anyone signed in reads" on public.sunday_reward_catalog
  for select using (auth.role() = 'authenticated');

-- the one reward that exists today (Field Trip › Chicago, first completion): 5 points + the Tenny sticker.
insert into public.sunday_reward_catalog (reward_key, points, sticker_id, note)
values ('chicago_first_complete', 5, 'tenny', 'Hop with Tenny: first completion of all ten squares (Tenny sticker, as today)')
on conflict (reward_key) do nothing;

-- ------------------------------------------------------------------ earned rewards (one row per child per reward)
create table if not exists public.sunday_child_rewards (
  child_id    uuid not null references public.sunday_children(id) on delete cascade,
  reward_key  text not null references public.sunday_reward_catalog(reward_key),
  points      smallint not null,
  sticker_id  text,
  earned_at   timestamptz not null default now(),
  source      text not null default 'play' check (source in ('play', 'guest_transfer')),
  primary key (child_id, reward_key)     -- this key is what makes a retry or refresh unable to double-award
);
alter table public.sunday_child_rewards enable row level security;
create policy "rewards: family reads" on public.sunday_child_rewards
  for select using (exists (select 1 from public.sunday_children c where c.id = child_id and c.parent_id = auth.uid()));
-- no INSERT/UPDATE/DELETE policies: rows are only written by sunday_grant_reward()

-- ------------------------------------------------------------------ sticker positions on the corkboard
create table if not exists public.sunday_sticker_placements (
  child_id    uuid not null references public.sunday_children(id) on delete cascade,
  sticker_id  text not null,
  x           real not null check (x between 0 and 1),
  y           real not null check (y between 0 and 1),
  rotation    real not null default 0 check (rotation between -45 and 45),
  updated_at  timestamptz not null default now(),
  primary key (child_id, sticker_id)
);
alter table public.sunday_sticker_placements enable row level security;
-- a child may only place stickers they have actually earned
create policy "placements: family reads" on public.sunday_sticker_placements
  for select using (exists (select 1 from public.sunday_children c where c.id = child_id and c.parent_id = auth.uid()));
create policy "placements: place earned stickers" on public.sunday_sticker_placements
  for insert with check (
    exists (select 1 from public.sunday_children c where c.id = child_id and c.parent_id = auth.uid())
    and exists (select 1 from public.sunday_child_rewards r where r.child_id = sunday_sticker_placements.child_id and r.sticker_id = sunday_sticker_placements.sticker_id));
create policy "placements: move" on public.sunday_sticker_placements
  for update using (exists (select 1 from public.sunday_children c where c.id = child_id and c.parent_id = auth.uid()))
  with check (exists (select 1 from public.sunday_children c where c.id = child_id and c.parent_id = auth.uid()));

-- ------------------------------------------------------------------ game progress (rounds, places finished, …)
create table if not exists public.sunday_child_progress (
  child_id    uuid not null references public.sunday_children(id) on delete cascade,
  game_key    text not null check (char_length(game_key) between 1 and 48),   -- 'chicago', 'baa', 'palmas' …
  data        jsonb not null default '{}'::jsonb check (pg_column_size(data) < 4096),
  updated_at  timestamptz not null default now(),
  primary key (child_id, game_key)
);
alter table public.sunday_child_progress enable row level security;
create policy "progress: family reads" on public.sunday_child_progress
  for select using (exists (select 1 from public.sunday_children c where c.id = child_id and c.parent_id = auth.uid()));
create policy "progress: family writes" on public.sunday_child_progress
  for insert with check (exists (select 1 from public.sunday_children c where c.id = child_id and c.parent_id = auth.uid()));
create policy "progress: family updates" on public.sunday_child_progress
  for update using (exists (select 1 from public.sunday_children c where c.id = child_id and c.parent_id = auth.uid()))
  with check (exists (select 1 from public.sunday_children c where c.id = child_id and c.parent_id = auth.uid()));

-- ------------------------------------------------------------------ Halo Score (derived, capped at 100, never stored twice)
create or replace view public.sunday_child_halo with (security_invoker = true) as
  select c.id as child_id, least(100, coalesce(sum(r.points), 0))::int as halo
  from public.sunday_children c
  left join public.sunday_child_rewards r on r.child_id = c.id
  group by c.id;

-- ------------------------------------------------------------------ the only way to grant a reward
create or replace function public.sunday_grant_reward(p_child uuid, p_reward text, p_source text default 'play')
returns table (granted boolean, halo int, sticker_id text)
language plpgsql security definer set search_path = public as $$
declare
  cat public.sunday_reward_catalog%rowtype;
  inserted int;
begin
  if not exists (select 1 from public.sunday_children c where c.id = p_child and c.parent_id = auth.uid()) then
    raise exception 'not your child profile' using errcode = '42501';
  end if;
  if not public.sunday_has_consent(auth.uid()) then
    raise exception 'parental consent not verified' using errcode = '42501';
  end if;
  if p_source not in ('play', 'guest_transfer') then
    raise exception 'bad source';
  end if;
  select * into cat from public.sunday_reward_catalog where reward_key = p_reward and active;
  if not found then
    raise exception 'unknown reward %', p_reward;
  end if;
  insert into public.sunday_child_rewards (child_id, reward_key, points, sticker_id, source)
  values (p_child, cat.reward_key, cat.points, cat.sticker_id, p_source)
  on conflict (child_id, reward_key) do nothing;
  get diagnostics inserted = row_count;
  update public.sunday_children set last_active_at = now() where id = p_child;
  return query select inserted = 1, (select h.halo from public.sunday_child_halo h where h.child_id = p_child), cat.sticker_id;
end $$;
revoke all on function public.sunday_grant_reward(uuid, text, text) from public, anon;
grant execute on function public.sunday_grant_reward(uuid, text, text) to authenticated;

-- ------------------------------------------------------------------ parent-only: delete a child (needs a recent sign-in)
create or replace function public.sunday_delete_child(p_child uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  signed_in_at bigint;
begin
  -- the most recent authentication time in this session's JWT (magic link / password), in seconds
  select max((a->>'timestamp')::bigint) into signed_in_at
  from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) a;
  if signed_in_at is null or signed_in_at < extract(epoch from now()) - 15 * 60 then
    raise exception 'please sign in again to delete a profile' using errcode = '42501';
  end if;
  delete from public.sunday_children where id = p_child and parent_id = auth.uid();
  if not found then
    raise exception 'not your child profile' using errcode = '42501';
  end if;
end $$;
revoke all on function public.sunday_delete_child(uuid) from public, anon;
grant execute on function public.sunday_delete_child(uuid) to authenticated;

-- ------------------------------------------------------------------ table privileges (RLS still applies on top)
revoke all on public.sunday_parent_consent, public.sunday_consent_methods, public.sunday_consent_outbox, public.sunday_children, public.sunday_reward_catalog,
  public.sunday_child_rewards, public.sunday_sticker_placements, public.sunday_child_progress from anon;
grant select on public.sunday_parent_consent, public.sunday_consent_methods to authenticated;
grant select, insert, update on public.sunday_children to authenticated;
grant select on public.sunday_reward_catalog, public.sunday_child_rewards, public.sunday_child_halo to authenticated;
grant select, insert, update on public.sunday_sticker_placements, public.sunday_child_progress to authenticated;

commit;

-- ------------------------------------------------------------------ after running: quick checks (read-only)
-- select table_name from information_schema.tables where table_schema = 'public' and table_name like 'sunday_%';
-- select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename like 'sunday_%';
-- select * from public.sunday_reward_catalog;
-- select method, enabled, self_serve from public.sunday_consent_methods;
