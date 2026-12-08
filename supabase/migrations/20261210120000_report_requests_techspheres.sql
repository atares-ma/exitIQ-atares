-- TechSpheres opt-in on the detailed report request (Dez. 2026).
alter table public.report_requests add column if not exists techspheres boolean not null default false;
