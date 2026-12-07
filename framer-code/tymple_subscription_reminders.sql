-- Payment reminder emails for tymple.com/admin > Macro Edits > Growth > Subscriptions
-- 2026-12-03. Safe to run more than once. Run tymple_subscriptions.sql first.
--
-- Every morning at 8:00 Central (14:00 UTC) a pg_cron job looks at public.tymple_subscriptions and emails
-- team@tymple.com and admin@meganbaptist.com when a payment is:
--   * due in 3 days
--   * due today
--   * overdue and still not marked paid: every 2 days after the due date (2, 4, 6 ... days late) until
--     someone presses "Mark paid" (which moves next_due to next month and stops them)
-- Emails go out through Resend from reminders@notify.tymple.com (notify.tymple.com is verified in the
-- tymplebackend Resend account; DNS records at GoDaddy, all under notify.tymple.com).
-- Each reminder is logged in public.tymple_subscription_reminders so it is never sent twice.
--
-- Needs one secret in Supabase Vault (Project Settings > Vault, or Integrations > Vault):
--   name: resend_api_key   value: a Resend API key (tymplebackend account) with sending access

create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists public.tymple_subscription_reminders (
    id               bigint generated always as identity primary key,
    subscription_id  bigint not null references public.tymple_subscriptions (id) on delete cascade,
    due_date         date not null,
    kind             text not null check (kind in ('before', 'due', 'overdue')),
    sent_at          timestamptz not null default now(),
    request_id       bigint,                       -- net._http_response.id, to look up Resend's answer
    unique (subscription_id, due_date, kind)
);

-- 2026-12-06: overdue reminders repeat every 2 days, so one row per (due date, days late)
alter table public.tymple_subscription_reminders add column if not exists days_late smallint not null default 0;
alter table public.tymple_subscription_reminders drop constraint if exists tymple_subscription_reminders_subscription_id_due_date_kind_key;
alter table public.tymple_subscription_reminders drop constraint if exists tymple_subscription_reminders_once;
alter table public.tymple_subscription_reminders add constraint tymple_subscription_reminders_once unique (subscription_id, due_date, kind, days_late);

alter table public.tymple_subscription_reminders enable row level security;

drop policy if exists "subscription reminders: super admins can read" on public.tymple_subscription_reminders;
create policy "subscription reminders: super admins can read"
    on public.tymple_subscription_reminders for select
    to authenticated
    using (public.tymple_is_admin());

revoke all on public.tymple_subscription_reminders from anon;

create or replace function public.tymple_html(t text)
returns text language sql immutable as $$
    select replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
$$;

-- p_today: pretend it's this day (for testing). p_dry_run: list what would go out, send nothing, log nothing.
create or replace function public.tymple_send_subscription_reminders(p_today date default null, p_dry_run boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_today   date := coalesce(p_today, (now() at time zone 'America/Chicago')::date);
    v_to      jsonb := '["team@tymple.com", "admin@meganbaptist.com"]'::jsonb;
    v_key     text;
    v_out     jsonb := '[]'::jsonb;
    r         record;
    v_kind    text;
    v_cost    text;
    v_when    text;
    v_subject text;
    v_lead    text;
    v_html    text;
    v_req     bigint;
begin
    if not p_dry_run then
        select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
        if v_key is null or v_key = '' then
            raise exception 'No Resend key yet: add a Vault secret named resend_api_key.';
        end if;
    end if;

    for r in
        select s.*, s.next_due - v_today as days_left
        from public.tymple_subscriptions s
        where s.next_due is not null
          and (s.next_due - v_today in (3, 0) or (s.next_due < v_today and (v_today - s.next_due) % 2 = 0))
        order by s.next_due, s.name
    loop
        v_kind := case r.days_left when 3 then 'before' when 0 then 'due' else 'overdue' end;

        continue when exists (
            select 1 from public.tymple_subscription_reminders x
            where x.subscription_id = r.id and x.due_date = r.next_due and x.kind = v_kind
              and x.days_late = greatest(-r.days_left, 0)
        );

        v_cost := case when r.monthly_cost is null then 'the payment' else '$' || to_char(r.monthly_cost, 'FM999,990.00') end;
        v_when := to_char(r.next_due, 'FMDay, FMMonth FMDD');
        v_subject := case v_kind
            when 'before'  then r.name || ' payment due in 3 days (' || v_when || ')'
            when 'due'     then r.name || ' payment is due today'
            else                'Overdue: ' || r.name || ' payment was due ' || v_when || ' (' || -r.days_left || ' days ago)'
        end;
        v_lead := case v_kind
            when 'before'  then public.tymple_html(r.name) || ' bills <b>' || v_cost || '</b> on <b>' || v_when || '</b>, 3 days from now.'
            when 'due'     then public.tymple_html(r.name) || ' bills <b>' || v_cost || '</b> today, <b>' || v_when || '</b>.'
            else                public.tymple_html(r.name) || ' (<b>' || v_cost || '</b>) was due <b>' || v_when || '</b>, ' || -r.days_left || ' days ago, and still isn''t marked paid. Check that the card went through, then mark it paid.'
        end;
        v_html :=
            '<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#1b2235">'
            || '<p>' || v_lead || '</p>'
            || case when r.billing_url is not null
                    then '<p><a href="' || public.tymple_html(r.billing_url) || '">Open ' || public.tymple_html(r.name) || ' billing</a></p>' else '' end
            || case when r.notes is not null then '<p style="color:#5b6478">Notes: ' || public.tymple_html(r.notes) || '</p>' else '' end
            || '<p>Once it''s paid, press <b>Mark paid</b> on '
            || '<a href="https://tymple.com/admin?tab=subscriptions">tymple.com/admin &rsaquo; Subscriptions</a>'
            || ' so the next due date moves to next month and the overdue reminders stop.</p>'
            || '<p style="color:#8a93a6;font-size:12px">Sent by the tymple Subscriptions page: 3 days before, on the day, then every 2 days while it''s overdue and not marked paid.</p>'
            || '</div>';

        if not p_dry_run then
            select net.http_post(
                url     := 'https://api.resend.com/emails',
                headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
                body    := jsonb_build_object('from', 'tymple <reminders@notify.tymple.com>', 'to', v_to, 'subject', v_subject, 'html', v_html)
            ) into v_req;
            insert into public.tymple_subscription_reminders (subscription_id, due_date, kind, days_late, request_id)
            values (r.id, r.next_due, v_kind, greatest(-r.days_left, 0), v_req);
        end if;

        v_out := v_out || jsonb_build_object('service', r.name, 'kind', v_kind, 'due', r.next_due, 'subject', v_subject);
    end loop;

    return jsonb_build_object('today', v_today, 'dry_run', p_dry_run, 'reminders', v_out);
end;
$$;

-- only the scheduled job (and the SQL editor) can run it
revoke all on function public.tymple_send_subscription_reminders(date, boolean) from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'tymple-subscription-reminders';
select cron.schedule('tymple-subscription-reminders', '0 14 * * *', $job$select public.tymple_send_subscription_reminders()$job$);

-- Try it without sending anything (pretend it's Dec 17, 3 days before Framer renews):
--   select public.tymple_send_subscription_reminders('2026-12-17', true);
-- After a real run, Resend's answers:
--   select r.kind, s.name, h.status_code, h.content from public.tymple_subscription_reminders r
--   join public.tymple_subscriptions s on s.id = r.subscription_id left join net._http_response h on h.id = r.request_id
--   order by r.sent_at desc;
