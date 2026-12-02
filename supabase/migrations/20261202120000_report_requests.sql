-- Requests for a detailed report from the result page. The Edge Function
-- report-request writes the row (service role) after checking that the caller
-- owns the assessment, then mails the atares team and the user.
create table public.report_requests (
  id              uuid        primary key default gen_random_uuid(),
  assessment_id   uuid        not null references public.assessments (id) on delete cascade,
  owner_id        uuid        not null references auth.users (id) on delete cascade,
  full_name       text        not null check (char_length(full_name) between 1 and 120),
  email           text        not null check (char_length(email) between 3 and 200),
  company         text        check (char_length(company) <= 200),
  phone           text        check (char_length(phone) <= 60),
  note            text        check (char_length(note) <= 2000),
  consent_at      timestamptz not null,
  team_email_id   text,
  user_email_id   text,
  status          text        not null default 'received' check (status in ('received','sent','send_failed')),
  error           text        check (char_length(error) <= 1000),
  created_at      timestamptz not null default now()
);

create index report_requests_assessment_idx on public.report_requests (assessment_id, created_at desc);
create index report_requests_owner_idx on public.report_requests (owner_id);

alter table public.report_requests enable row level security;

-- Owners may see their own requests (e.g. to show "angefordert am …"); writes only via the function.
create policy "owner reads report requests" on public.report_requests for select to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.report_requests from anon, authenticated;
grant select on public.report_requests to authenticated;

-- Analytics stage names are free text; the event list gets no new value (contact_request is reused).
