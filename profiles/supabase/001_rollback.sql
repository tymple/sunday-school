-- Rollback for 001_sunday_child_profiles.sql. Removes ONLY what 001 created (all prefixed "sunday_", except the
-- existing sunday_events analytics table, which 001 never touches).
-- WARNING: this deletes every child profile, consent record, earned reward and sticker placement. Export first:
--   Supabase › Table Editor › each sunday_* table › Export to CSV  (or a database backup, see PLAN.md §6).

begin;
drop function if exists public.sunday_delete_child(uuid);
drop function if exists public.sunday_grant_reward(uuid, text, text);
drop view if exists public.sunday_child_halo;
drop table if exists public.sunday_child_progress;
drop table if exists public.sunday_sticker_placements;
drop table if exists public.sunday_child_rewards;
drop table if exists public.sunday_reward_catalog;
drop table if exists public.sunday_children;
drop function if exists public.sunday_revoke_consent();
drop function if exists public.sunday_give_consent(text, text, int);
drop function if exists public.sunday_has_consent(uuid);
drop table if exists public.sunday_consent_outbox;
drop table if exists public.sunday_parent_consent;
drop table if exists public.sunday_consent_methods;
commit;
