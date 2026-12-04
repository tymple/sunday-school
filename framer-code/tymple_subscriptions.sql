-- Paid services in the tymple tech stack (tymple.com/admin > Macro Edits > Growth > Subscriptions)
-- 2026-12-03. Safe to run more than once.
--
-- One row per paid service: what it costs each month and when the next payment is due.
-- Only Super Admins can read or change rows (public.tymple_is_admin()).

create table if not exists public.tymple_subscriptions (
    id            bigint generated always as identity primary key,
    name          text not null,
    monthly_cost  numeric(10, 2),                 -- USD; blank until someone enters it
    next_due      date,                           -- the next payment date
    due_day       smallint,                       -- day of the month it bills on (kept so "Mark paid" doesn't drift after a short month)
    last_paid_on  date,
    billing_url   text,                           -- where to manage billing for this service
    notes         text,
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now(),
    constraint tymple_subscriptions_name_len check (char_length(name) between 1 and 80),
    constraint tymple_subscriptions_cost check (monthly_cost is null or monthly_cost >= 0),
    constraint tymple_subscriptions_due_day check (due_day is null or due_day between 1 and 31),
    constraint tymple_subscriptions_notes_len check (notes is null or char_length(notes) <= 500)
);

create unique index if not exists tymple_subscriptions_name_idx on public.tymple_subscriptions (lower(name));

create or replace function public.tymple_subscriptions_touch()
returns trigger language plpgsql as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists tymple_subscriptions_touch on public.tymple_subscriptions;
create trigger tymple_subscriptions_touch
    before update on public.tymple_subscriptions
    for each row execute function public.tymple_subscriptions_touch();

alter table public.tymple_subscriptions enable row level security;

drop policy if exists "subscriptions: super admins only" on public.tymple_subscriptions;
create policy "subscriptions: super admins only"
    on public.tymple_subscriptions for all
    to authenticated
    using (public.tymple_is_admin())
    with check (public.tymple_is_admin());

revoke all on public.tymple_subscriptions from anon;
grant select, insert, update, delete on public.tymple_subscriptions to authenticated;

-- The services we pay for today. Cost and due date are filled in on the admin page.
insert into public.tymple_subscriptions (name, billing_url) values
    ('Framer',      'https://framer.com/projects'),
    ('Supabase',    'https://supabase.com/dashboard/org/_/billing'),
    ('Claude',      'https://claude.ai/settings/billing'),
    ('ElevenLabs',  'https://elevenlabs.io/app/subscription')
on conflict ((lower(name))) do nothing;

-- Check (as a Super Admin): select name, monthly_cost, next_due from public.tymple_subscriptions order by next_due nulls last;
