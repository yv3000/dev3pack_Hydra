create table if not exists public.reports (
  id bigint generated always as identity primary key,
  address text not null,
  reason text not null,
  created_at timestamptz not null default now()
);
create index if not exists reports_address_idx on public.reports (address);
alter table public.reports enable row level security;
drop policy if exists "Public read reports" on public.reports;
create policy "Public read reports" on public.reports for select using (true);
