-- Bank linking through Plaid. Only the "plaid" edge function (service role) can read or write these tables:
-- RLS is on with no policies, so the public (anon) key gets nothing.
create table if not exists public.plaid_items (
  ref_hash text primary key,              -- sha256 of the opaque reference the phone keeps; the reference itself is never stored
  item_id text not null,
  access_token_enc text not null,         -- AES-256-GCM encrypted with the TOKEN_ENC_KEY function secret
  institution_id text,
  institution_name text,
  status text not null default 'connected',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.plaid_items enable row level security;
revoke all on public.plaid_items from anon, authenticated;

create table if not exists public.plaid_rate (
  key text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (key, window_start)
);
alter table public.plaid_rate enable row level security;
revoke all on public.plaid_rate from anon, authenticated;

-- Counts a request and says whether it is still under the limit for the current window.
create or replace function public.plaid_hit(p_key text, p_limit int, p_window_secs int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_secs) * p_window_secs);
  n int;
begin
  insert into plaid_rate as r (key, window_start, hits) values (p_key, w, 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into n;
  if random() < 0.02 then delete from plaid_rate where window_start < now() - interval '1 day'; end if;
  return n <= p_limit;
end;
$$;
revoke all on function public.plaid_hit(text, int, int) from public, anon, authenticated;
grant execute on function public.plaid_hit(text, int, int) to service_role;
