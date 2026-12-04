-- 003: People list for tymple.com/admin > Macro Edits > Growth > Sunday School (Super Admins only)
-- One row per Sunday School account: grown-ups (anyone who started parental consent or added a child)
-- and the child profiles under them. Children are shown by nickname only; no other child data leaves the database.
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
    ),
    kids as (
        select c.id, c.parent_id, c.nickname, c.age, c.created_at, c.last_active_at,
               coalesce((select sum(r.points) from public.sunday_child_rewards r where r.child_id = c.id), 0) as points,
               (select count(distinct r.sticker_id) from public.sunday_child_rewards r where r.child_id = c.id and r.sticker_id is not null) as stickers
        from public.sunday_children c
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.parent_id,
        'email', u.email,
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
