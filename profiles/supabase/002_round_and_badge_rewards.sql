-- 002: Hop with Tenny rewards by round, and the Feed the Village badge
-- Each of the four rounds (A–D) earns 1 Halo Point the first time a child finishes it; the Tenny sticker is earned
-- only once all four rounds are finished. The old one-off reward (5 points + sticker on the first completion) stops
-- being granted; children who already have it keep it.
-- Run once in the Supabase SQL editor. Safe to run again.

insert into public.sunday_reward_catalog (reward_key, points, sticker_id, note) values
  ('chicago_round_1', 1, null, 'Hop with Tenny: round 1 finished'),
  ('chicago_round_2', 1, null, 'Hop with Tenny: round 2 finished'),
  ('chicago_round_3', 1, null, 'Hop with Tenny: round 3 finished'),
  ('chicago_round_4', 1, null, 'Hop with Tenny: round 4 finished'),
  ('chicago_all_rounds', 0, 'tenny', 'Hop with Tenny: all four rounds finished (Tenny sticker)')
on conflict (reward_key) do update set points = excluded.points, sticker_id = excluded.sticker_id, note = excluded.note, active = true;

update public.sunday_reward_catalog set active = false where reward_key = 'chicago_first_complete';

-- the same grant function, plus: the all-rounds sticker needs all four round rewards first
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
  if p_reward = 'chicago_all_rounds' and (
    select count(*) from public.sunday_child_rewards r
    where r.child_id = p_child and r.reward_key in ('chicago_round_1', 'chicago_round_2', 'chicago_round_3', 'chicago_round_4')
  ) < 4 then
    raise exception 'all four rounds are not finished yet';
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

-- check:
-- select reward_key, points, sticker_id, active from public.sunday_reward_catalog order by reward_key;

-- Salt, Jordan ("Feed the Village"): the badge goes into My Stickers; no Halo Points
insert into public.sunday_reward_catalog (reward_key, points, sticker_id, note) values
  ('salt_feed_village', 0, 'feed-the-village', 'Feed the Village: all ten baskets filled (badge sticker)')
on conflict (reward_key) do update set points = excluded.points, sticker_id = excluded.sticker_id, note = excluded.note, active = true;
