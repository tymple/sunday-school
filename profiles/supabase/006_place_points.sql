-- 006: Halo Points for the field trip places
-- Timbuktu (All 66 Books) now gives 5 Halo Points with its sticker. Finishing Baa, Bird Island, Palmas or Happy Valley
-- gives 1 Halo Point each, the first time. Salt (Feed the Village) stays a sticker with no points.
-- Children and grown-ups who already earned the All 66 Books sticker get the 5 points too.
-- Run once in the Supabase SQL editor (after 001–005). Safe to run again.

insert into public.sunday_reward_catalog (reward_key, points, sticker_id, note) values
  ('timbuktu_all_books', 5, 'all-66-books', 'All 66 Books: every book of the Bible sorted onto its shelf at Timbuktu (5 Halo Points and the sticker)'),
  ('baa_done', 1, null, 'Baa, England (Jesus Loves Me): finished'),
  ('bird_island_done', 1, null, 'Bird Island, China (His Eye Is on the Sparrow): finished'),
  ('palmas_done', 1, null, 'Palmas, Brazil (Shout Day): finished'),
  ('happy_valley_done', 1, null, 'Happy Valley, Australia (Be a Good Neighbor): finished')
on conflict (reward_key) do update set points = excluded.points, sticker_id = excluded.sticker_id, note = excluded.note, active = true;

-- rewards keep the points they were granted with: bring the stickers already earned up to 5
update public.sunday_child_rewards set points = 5 where reward_key = 'timbuktu_all_books' and points <> 5;
update public.sunday_adult_rewards set points = 5 where reward_key = 'timbuktu_all_books' and points <> 5;

-- check:
-- select reward_key, points, sticker_id, active from public.sunday_reward_catalog order by reward_key;
