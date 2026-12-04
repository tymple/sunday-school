-- 005: grown-ups earn Halo Points and stickers too, on the server, and the admin People list shows them
-- A grown-up who plays as themselves ("Just me") used to keep their Halo and stickers on the device only. Their rewards
-- now go through the same catalog and the same rules as a child's (each reward once; the Tenny sticker only after all
-- four rounds), into their own table, so they follow them to any device and show in tymple.com/admin.
-- The People list also gains each grown-up's name (the one they gave with their puppet) and their Halo and stickers,
-- and lists grown-ups who only play as themselves (no consent or child profile).
-- Run once in the Supabase SQL editor (after 001–004). Safe to run again.

create table if not exists public.sunday_adult_rewards (
  user_id     uuid not null references auth.users(id) on delete cascade,
  reward_key  text not null references public.sunday_reward_catalog(reward_key),
  points      int not null default 0,
  sticker_id  text,
  source      text not null default 'play',
  earned_at   timestamptz not null default now(),
  primary key (user_id, reward_key)      -- a retry or refresh can't award twice
);
alter table public.sunday_adult_rewards enable row level security;
drop policy if exists "adult rewards: own read" on public.sunday_adult_rewards;
create policy "adult rewards: own read" on public.sunday_adult_rewards
  for select using (user_id = auth.uid());
-- no INSERT/UPDATE/DELETE policies: rows are only written by sunday_grant_adult_reward()
revoke all on public.sunday_adult_rewards from anon;
grant select on public.sunday_adult_rewards to authenticated;

-- the only way a grown-up earns a reward: amounts come from the catalog, never the browser
create or replace function public.sunday_grant_adult_reward(p_reward text)
returns table (granted boolean, halo int, sticker_id text)
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  cat public.sunday_reward_catalog%rowtype;
  inserted int;
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select * into cat from public.sunday_reward_catalog where reward_key = p_reward and active;
  if not found then
    raise exception 'unknown reward %', p_reward;
  end if;
  if p_reward = 'chicago_all_rounds' and (
    select count(*) from public.sunday_adult_rewards r
    where r.user_id = me and r.reward_key in ('chicago_round_1', 'chicago_round_2', 'chicago_round_3', 'chicago_round_4')
  ) < 4 then
    raise exception 'all four rounds are not finished yet';
  end if;
  insert into public.sunday_adult_rewards (user_id, reward_key, points, sticker_id)
  values (me, cat.reward_key, cat.points, cat.sticker_id)
  on conflict (user_id, reward_key) do nothing;
  get diagnostics inserted = row_count;
  return query select inserted = 1,
    (select least(100, coalesce(sum(r.points), 0))::int from public.sunday_adult_rewards r where r.user_id = me),
    cat.sticker_id;
end $$;
revoke all on function public.sunday_grant_adult_reward(text) from public, anon;
grant execute on function public.sunday_grant_adult_reward(text) to authenticated;

-- People (replaces 003's): grown-ups now carry name, halo and stickers
create or replace function public.sunday_school_people()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v jsonb;
begin
    if not public.tymple_is_admin() then
        raise exception 'Super Admins only.';
    end if;

    with parents as (
        select parent_id from public.sunday_parent_consent
        union
        select parent_id from public.sunday_children
        union
        select user_id from public.sunday_adult_rewards
        union
        select id from auth.users where raw_user_meta_data ? 'sunday_avatar'   -- made a puppet to play as themselves
    ),
    kids as (
        select c.id, c.parent_id, c.nickname, c.age, c.created_at, c.last_active_at,
               least(100, coalesce((select sum(r.points) from public.sunday_child_rewards r where r.child_id = c.id), 0)) as points,
               (select count(distinct r.sticker_id) from public.sunday_child_rewards r where r.child_id = c.id and r.sticker_id is not null) as stickers
        from public.sunday_children c
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.parent_id,
        'email', u.email,
        'name', nullif(trim(u.raw_user_meta_data->>'sunday_name'), ''),
        'points', least(100, coalesce((select sum(r.points) from public.sunday_adult_rewards r where r.user_id = p.parent_id), 0)),
        'stickers', (select count(distinct r.sticker_id) from public.sunday_adult_rewards r where r.user_id = p.parent_id and r.sticker_id is not null),
        'joined', coalesce(pc.requested_at, u.created_at),
        'last_sign_in', u.last_sign_in_at,
        'consent', coalesce(pc.status, 'none'),
        'children', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', k.id, 'nickname', k.nickname, 'age', k.age, 'joined', k.created_at,
                'last_active', k.last_active_at, 'points', k.points, 'stickers', k.stickers
            ) order by k.created_at)
            from kids k where k.parent_id = p.parent_id), '[]'::jsonb)
    ) order by coalesce(pc.requested_at, u.created_at) desc), '[]'::jsonb)
    into v
    from parents p
    join auth.users u on u.id = p.parent_id
    left join public.sunday_parent_consent pc on pc.parent_id = p.parent_id;

    return v;
end;
$$;
revoke all on function public.sunday_school_people() from public, anon;
grant execute on function public.sunday_school_people() to authenticated;

-- check:
-- select user_id, reward_key, points, sticker_id, earned_at from public.sunday_adult_rewards order by earned_at desc;
