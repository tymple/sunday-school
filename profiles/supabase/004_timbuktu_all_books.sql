-- Timbuktu, Mali ("All 66 Books"): sorting every book of the Bible onto the Old and New Testament shelves
-- (six piles in a row) puts the All 66 Books sticker into My Stickers; no Halo Points, like Feed the Village.
insert into public.sunday_reward_catalog (reward_key, points, sticker_id, note) values
  ('timbuktu_all_books', 0, 'all-66-books', 'All 66 Books: every book of the Bible sorted onto its shelf at Timbuktu (badge sticker)')
on conflict (reward_key) do update set points = excluded.points, sticker_id = excluded.sticker_id, note = excluded.note, active = true;
