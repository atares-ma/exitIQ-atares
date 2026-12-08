-- Confirmation e-mails with the Checkliste Exit-Vorbereitung (Dez. 2026). Written only by the
-- Edge Function checklist-mail with the service role; no access for app users.
create table if not exists public.checklist_mails (
  id            uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  owner_id      uuid not null references auth.users (id) on delete cascade,
  email         text not null check (char_length(email) <= 200),
  status        text not null default 'pending' check (status in ('pending', 'sent', 'send_failed')),
  email_id      text,
  error         text,
  created_at    timestamptz not null default now()
);
create index if not exists checklist_mails_owner_created on public.checklist_mails (owner_id, created_at desc);
alter table public.checklist_mails enable row level security;
