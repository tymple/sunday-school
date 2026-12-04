-- Sunday School analytics (tymple.com/sunday -> tymple.com/admin > Macro Edits > Growth > Sunday School)
-- 2026-11-29; every game counted, with a per-game breakdown, 2026-12-04; unique visits and unique players,
-- 2026-12-04; average time per visit, 2026-12-04. Safe to run more than once.
--
-- The Sunday page writes one row per thing that happens (a visit, a video play, a game,
-- an answer, a lesson download...). Anyone visiting can ADD rows (the login page is seen
-- before sign-in), nobody can read or change them except Super Admins, through
-- sunday_school_stats() below.

create table if not exists public.sunday_events (
    id          bigint generated always as identity primary key,
    created_at  timestamptz not null default now(),
    user_id     uuid default auth.uid(),
    session_id  text not null,
    event       text not null,
    detail      jsonb not null default '{}'::jsonb,
    device      text,
    constraint sunday_events_event_len check (char_length(event) between 1 and 40),
    constraint sunday_events_session_len check (char_length(session_id) between 8 and 64),
    constraint sunday_events_detail_size check (pg_column_size(detail) < 2000),
    constraint sunday_events_device check (device is null or device in ('phone', 'tablet', 'desktop'))
);

create index if not exists sunday_events_created_idx on public.sunday_events (created_at desc);
create index if not exists sunday_events_event_idx on public.sunday_events (event, created_at desc);

alter table public.sunday_events enable row level security;

drop policy if exists "sunday events: anyone can add their own" on public.sunday_events;
create policy "sunday events: anyone can add their own"
    on public.sunday_events for insert
    to anon, authenticated
    with check (user_id is null or user_id = auth.uid());

drop policy if exists "sunday events: super admins can read" on public.sunday_events;
create policy "sunday events: super admins can read"
    on public.sunday_events for select
    to authenticated
    using (public.tymple_is_admin());

-- One call returns everything the admin page shows, for the last p_days days.
create or replace function public.sunday_school_stats(p_days int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_from timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)));
    v jsonb;
begin
    if not public.tymple_is_admin() then
        raise exception 'Super Admins only.';
    end if;

    -- who: a visitor is the signed-in account, else this device's visitor id (detail.vid, kept in localStorage),
    -- else (older rows) the browser tab's session. A player is the same, narrowed to who was playing (detail.pl:
    -- a child profile's id, or 'adult'), so two children on one grown-up's account are two players.
    -- a game's start / finish: Hop to It, Tenny! on the landing page (game_*), Chicago on the field trip
    -- (ft_game_*), and the other field-trip places (ft_place_*, with the place in detail->>'place')
    with e as (
        select *,
            coalesce(user_id::text, detail->>'vid', session_id) as who,
            coalesce(user_id::text, detail->>'vid', session_id) || coalesce(':' || (detail->>'pl'), '') as player,
            event in ('game_start', 'ft_game_start', 'ft_place_start') as g_start,
            event in ('game_complete', 'ft_game_complete', 'ft_place_complete') as g_done,
            case when event in ('game_start', 'game_complete') then 'tenny'
                 when event in ('ft_game_start', 'ft_game_complete') then 'chicago'
                 when event in ('ft_place_start', 'ft_place_complete') then coalesce(detail->>'place', 'other')
            end as game
        from public.sunday_events where created_at >= v_from
    ),
    -- time on the page: each visit (a browser tab's session) sends the seconds it was on screen and in use, every time
    -- it's hidden or closed; a visit's time is the sum (one send capped at 4 hours, in case a screen was left on)
    t as (
        select session_id, max(device) as device, sum(least((detail->>'s')::numeric, 14400)) as secs
        from e where event = 'time_on_page' and detail->>'s' ~ '^[0-9]+(\.[0-9]+)?$'
        group by session_id
    )
    select jsonb_build_object(
        'from', v_from,
        'totals', jsonb_build_object(
            'visits',           (select count(distinct who) from e where event = 'page_view'),
            'page_views',       (select count(*) from e where event = 'page_view'),
            'signed_in_kids',   (select count(distinct user_id) from e where event = 'page_view' and user_id is not null),
            'login_requests',   (select count(*) from e where event = 'login_request'),
            'video_plays',      (select count(*) from e where event = 'video_play'),
            'game_starts',      (select count(*) from e where g_start),
            'games_finished',   (select count(*) from e where g_done),
            'answers_right',    (select count(*) from e where event = 'answer' and (detail->>'correct')::boolean),
            'answers_wrong',    (select count(*) from e where event = 'answer' and not (detail->>'correct')::boolean),
            'notebook_opens',   (select count(*) from e where event = 'notebook_open'),
            'lesson_downloads', (select count(*) from e where event = 'lesson_download'),
            'music_offs',       (select count(*) from e where event = 'music_toggle' and not (detail->>'on')::boolean),
            'avg_seconds',      (select round(avg(secs))::int from t),
            'timed_visits',     (select count(*) from t)
        ),
        'time_by_device', coalesce((
            select jsonb_object_agg(coalesce(device, 'unknown'), jsonb_build_object('avg_seconds', round(a)::int, 'visits', n))
            from (select device, avg(secs) as a, count(*) as n from t group by device) x
        ), '{}'::jsonb),
        -- each step counts unique visitors, so the funnel narrows honestly
        'funnel', jsonb_build_array(
            jsonb_build_object('step', 'Visited',          'n', (select count(distinct who) from e where event = 'page_view')),
            jsonb_build_object('step', 'Signed in',        'n', (select count(distinct who) from e where event = 'page_view' and user_id is not null)),
            jsonb_build_object('step', 'Played the video', 'n', (select count(distinct who) from e where event = 'video_play')),
            jsonb_build_object('step', 'Played a game',    'n', (select count(distinct who) from e where g_start)),
            jsonb_build_object('step', 'Finished a game',  'n', (select count(distinct who) from e where g_done)),
            jsonb_build_object('step', 'Downloaded lesson','n', (select count(distinct who) from e where event = 'lesson_download'))
        ),
        'daily', coalesce((
            select jsonb_agg(jsonb_build_object(
                'day', d.day,
                'visits', d.visits, 'video', d.video, 'games', d.games, 'downloads', d.downloads
            ) order by d.day)
            from (
                select g.day::date as day,
                    count(distinct e.who) filter (where e.event = 'page_view') as visits,
                    count(*) filter (where e.event = 'video_play')      as video,
                    count(*) filter (where e.g_start)                   as games,
                    count(*) filter (where e.event = 'lesson_download') as downloads
                from generate_series(date_trunc('day', v_from), date_trunc('day', now()), interval '1 day') g(day)
                left join e on date_trunc('day', e.created_at) = g.day
                group by g.day
            ) d
        ), '[]'::jsonb),
        'commandments', coalesce((
            select jsonb_agg(jsonb_build_object('n', c.n, 'right', c.r, 'wrong', c.w) order by c.n)
            from (
                select (detail->>'n')::int as n,
                    count(*) filter (where (detail->>'correct')::boolean) as r,
                    count(*) filter (where not (detail->>'correct')::boolean) as w
                from e where event = 'answer' and detail ? 'n'
                group by 1
            ) c
        ), '[]'::jsonb),
        -- each game: unique players, plays, and plays finished
        'games', coalesce((
            select jsonb_agg(jsonb_build_object('game', g.game, 'players', g.players, 'starts', g.starts, 'finishes', g.finishes) order by g.starts desc)
            from (
                select game,
                    count(distinct player) filter (where g_start) as players,
                    count(*) filter (where g_start) as starts,
                    count(*) filter (where g_done) as finishes
                from e where game is not null
                group by game
            ) g
        ), '[]'::jsonb),
        'devices', coalesce((
            select jsonb_object_agg(coalesce(device, 'unknown'), n)
            from (select device, count(distinct who) as n from e where event = 'page_view' group by device) x
        ), '{}'::jsonb),
        'recent', coalesce((
            select jsonb_agg(r order by r.created_at desc)
            from (
                select e.created_at, e.event, e.detail, e.device, (e.user_id is not null) as signed_in
                from e where e.event <> 'time_on_page' order by e.created_at desc limit 40
            ) r
        ), '[]'::jsonb)
    ) into v;
    return v;
end;
$$;

revoke all on function public.sunday_school_stats(int) from public;
grant execute on function public.sunday_school_stats(int) to authenticated;

-- Check (should return a json object with zeros until visits come in):
-- select public.sunday_school_stats(30);
