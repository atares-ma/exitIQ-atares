-- Affinity hand-over of report requests (optional, Dez. 2026).
alter table public.report_requests add column if not exists affinity_person_id bigint, add column if not exists affinity_error text;
