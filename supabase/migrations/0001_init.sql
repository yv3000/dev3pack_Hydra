begin;
create table public.wallets (
  owner text primary key, shield_pda text not null unique, guardian_chat_id text, armed_at timestamptz
);
create table public.sweeps (
  owner text primary key references public.wallets, nonce_account text not null unique,
  enc_tx bytea not null, created_at timestamptz not null default now()
);
create table public.events (
  id bigint generated always as identity primary key, owner text not null references public.wallets,
  signature text not null, type text not null, severity text not null, details jsonb not null,
  created_at timestamptz not null default now(), unique(owner,signature,type)
);
create table public.scans (
  id bigint generated always as identity primary key, url text, tx_hash text, verdict jsonb not null,
  created_at timestamptz not null default now()
);
create table public.intel_cache (domain text primary key, data jsonb not null, fetched_at timestamptz not null default now());
create table public.reports (
  target text primary key, category text not null, evidence jsonb not null, evidence_hash text not null, onchain_sig text
);
alter table public.wallets enable row level security;
alter table public.sweeps enable row level security;
alter table public.events enable row level security;
alter table public.scans enable row level security;
alter table public.intel_cache enable row level security;
alter table public.reports enable row level security;
alter publication supabase_realtime add table public.events;
commit;
