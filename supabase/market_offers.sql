-- Family Market curated deals (Phase 3) + coupon verification (Phase 4) + rewards
-- (Phase 7) + property area (Phase 8): read-only offer feed for the Deals Engine.
--
-- APPLIED to the live Supabase project "family-budget" (tltyotphmunrcwtpugcc) on 1 Dec 2026 as
-- migration "market_offers", with the owner's explicit approval (main at 3f909b6, incl. O-2). No secrets or keys
-- are in this file and none are needed: the app calls mk_offers with the public publishable key
-- (VITE_SUPABASE_ANON_KEY) already used by sync, and mk_offers is the only read path.
--
-- The owner inserts curated offers directly in Supabase until the admin phase (Phase 11) adds a
-- managed insert path (mk_insert below, plus the moderation RPCs mk_admin_offers,
-- mk_reports, mk_set_hidden). There is deliberately NO insert RPC in Phase 3.
--
-- Tables are closed to direct API access (RLS on, no policies). All access goes through the
-- security-definer functions below. Abuse limits: 500 reads per network per day, auto-hide
-- after 3 reports, per-network daily caps on the admin/report RPCs (Phase 12:
-- insert 50, set_hidden 100, report 50, admin-read 500).
--
-- Blocker fixes (30 Nov 2026, owner review):
--   * mk_offers is VOLATILE (it bumps the read counter). As STABLE it failed on every
--     call with "INSERT is not allowed in a non-volatile function". All counters now go
--     through mk_limit(); the separate market_offer_reads table is gone.
--   * New offers start HIDDEN (column default and mk_insert). The owner approves them.
--   * mk_insert ignores caller-supplied verifiedAt / fetchedAt / source: verified_at is
--     always null, fetched_at is the server time, source is Curated.
--   * The admin RPCs (mk_insert, mk_admin_offers, mk_reports, mk_set_hidden) require the
--     OWNER KEY: a long secret whose sha256 is stored in market_admin. The public anon key
--     alone can no longer use them. Set the key once in the SQL editor:
--       select public.mk_set_admin_key('<a long random secret, 24+ characters>');
--     Wrong keys are capped at 20 per network per day. This is not a login: see the
--     admin-path note below. The engine (app/src/market/engine.js)
-- is the single source of truth for staleness: this RPC returns live, non-hidden offers and the
-- engine hides stale prices.
-- Applied to the Supabase project "family-budget" as migration "market_offers" (when approved).

create table public.market_offers (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 140),
  merchant text not null check (length(merchant) between 1 and 80),
  category text not null check (category in ('deals', 'discounts', 'coupons', 'flash', 'amazon', 'affiliate', 'rewards', 'property', 'merchants')),
  price_cents integer check (price_cents >= 0),
  list_price_cents integer check (list_price_cents >= 0),
  currency text not null default 'USD' check (length(currency) = 3),
  url text not null check (url ~ '^https://'),
  image text not null default '' check (image = '' or image ~ '^https://'),
  fetched_at timestamptz not null default now(),
  expires_at timestamptz,
  starts_at timestamptz,
  code text check (code is null or code ~ '^[A-Za-z0-9-]{3,32}$'),
  -- When the source last confirmed the coupon code works (Phase 4). A coupon is only
  -- shown as "verified" when this is set AND fresh (< 24h, see app/src/market/coupons.js).
  -- Null means the code was never confirmed.
  verified_at timestamptz,
  -- Rewards (Phase 7): type + value + optional progress pair, all provided by the source.
  -- A missing progress pair means the source gave no progress data — the app then shows
  -- no progress bar and no percentage, never an invented one (see app/src/market/rewards.js).
  reward_type text check (reward_type is null or reward_type in ('points', 'cashback', 'bonus')),
  reward_value numeric check (reward_value is null or reward_value > 0),
  progress_current integer check (progress_current is null or progress_current >= 0),
  progress_target integer check (progress_target is null or progress_target > 0),
  -- Property (Phase 8): area/location exactly as the source provided it. Null means
  -- the source gave no location — the app then shows none, never an invented one
  -- (see app/src/market/merchants.js).
  area text check (area is null or length(area) between 1 and 120),
  source_name text not null default 'Curated' check (length(source_name) between 1 and 80),
  source_kind text not null default 'curated' check (source_kind in ('amazon', 'affiliate-network', 'merchant', 'curated')),
  reports integer not null default 0,
  -- New offers start hidden: nothing is public until the owner approves it.
  hidden boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (list_price_cents is null or price_cents is null or list_price_cents > price_cents),
  check (category <> 'coupons' or code is not null),
  check (category <> 'rewards' or (reward_type is not null and reward_value is not null))
);

create index market_offers_category_idx on public.market_offers (category, created_at desc) where not hidden;
create index market_offers_expires_idx on public.market_offers (expires_at) where not hidden;

create table public.market_offer_reports (
  offer_id uuid not null references public.market_offers(id) on delete cascade,
  reporter_hash text not null,
  reason text not null default '',
  created_at timestamptz not null default now(),
  primary key (offer_id, reporter_hash)
);

-- Per-network daily action counter for the read/admin/report RPCs (Phase 12).
-- One row per network per action kind per day; mk_limit() bumps it and raises
-- when the cap is hit, so a holder of the public anon key cannot spam inserts,
-- hide every offer, or flood reports without bound.
create table public.market_offer_limits (
  caller_hash text not null,
  kind text not null,
  day date not null,
  n integer not null default 0,
  primary key (caller_hash, kind, day)
);

alter table public.market_offers enable row level security;
alter table public.market_offer_reports enable row level security;
alter table public.market_offer_limits enable row level security;

-- The owner key (sha256 hex only, never the key itself). One row at most.
create table public.market_admin (
  id boolean primary key default true check (id),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  updated_at timestamptz not null default now()
);
alter table public.market_admin enable row level security;
revoke all on public.market_admin from anon, authenticated;
revoke all on public.market_offers from anon, authenticated;
revoke all on public.market_offer_reports from anon, authenticated;
revoke all on public.market_offer_limits from anon, authenticated;

-- Hash of the caller's network address (never stored in plain form). Same order as
-- rl_caller() in security_hardening.sql, which is live on the project:
--   1. cf-connecting-ip: set by Cloudflare in front of Supabase to the real client
--      address; a client cannot fake it.
--   2. x-real-ip, then the first X-Forwarded-For entry: fallbacks only.
-- (Fixed 1 Dec 2026, post-merge review O-2.) The previous version used the LAST
-- X-Forwarded-For entry. Behind Supabase's gateway that hop can be a shared proxy
-- address, which would put every user in one bucket: 500 feed reads a day would stop
-- deals for everyone, and 20 wrong owner keys from anywhere would lock the owner out.
-- This is best-effort rate-limit identity only, not authentication (see the
-- admin-path note below).
create or replace function public.mk_caller() returns text
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(
    nullif(trim(current_setting('request.headers', true)::json->>'cf-connecting-ip'), ''),
    nullif(trim(current_setting('request.headers', true)::json->>'x-real-ip'), ''),
    nullif(trim(split_part(current_setting('request.headers', true)::json->>'x-forwarded-for', ',', 1)), ''),
    'unknown') || ':mk', 'UTF8')), 'hex');
$$;

-- Daily per-network cap for one action kind (Phase 12). Raises when the cap is
-- hit; the caller sees 'Daily limit reached'. Internal only: never granted to
-- any role, only called by the security-definer RPCs below. Caps:
--   insert 50/day, set_hidden 100/day, report 50/day, admin-read 500/day.
-- The caps bound abuse by a holder of the public anon key; they do not make the
-- admin RPCs private — that needs Supabase Auth (see the admin-path note below).
create or replace function public.mk_limit(p_kind text, p_max integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  insert into public.market_offer_limits (caller_hash, kind, day, n)
  values (public.mk_caller(), p_kind, current_date, 1)
  on conflict (caller_hash, kind, day) do update set n = public.market_offer_limits.n + 1
  returning n into v_n;
  if v_n > p_max then raise exception 'Daily limit reached for %.', p_kind; end if;
end $$;

-- Public shape of an offer, matching the app's offer object (app/src/market/offers.js).
-- No internal fields (no report counts, no hidden flag). pctOff is computed by the app.
create or replace function public.mk_public(o public.market_offers)
returns json language sql stable set search_path = '' as $$
  select json_build_object(
    'id', o.id, 'title', o.title, 'merchant', o.merchant, 'category', o.category,
    'priceCents', o.price_cents, 'listPriceCents', o.list_price_cents, 'currency', o.currency,
    'url', o.url, 'image', o.image,
    'fetchedAt', o.fetched_at, 'expiresAt', o.expires_at, 'startsAt', o.starts_at,
    'code', o.code, 'verifiedAt', o.verified_at,
    'rewardType', o.reward_type, 'rewardValue', o.reward_value,
    'progress', case when o.progress_current is not null and o.progress_target is not null
      then json_build_object('current', o.progress_current, 'target', o.progress_target) end,
    'area', o.area,
    'source', json_build_object('name', o.source_name, 'kind', o.source_kind));
$$;

-- Read live, non-hidden curated offers (newest first). At most 500 reads per network per day.
-- p_category null means all categories. Limit is capped at 100.
create or replace function public.mk_offers(p_category text default null, p_limit integer default 60)
returns json language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.mk_limit('read', 500);
  return (
    select coalesce(json_agg(public.mk_public(o) order by o.created_at desc), '[]'::json)
    from (
      select * from public.market_offers o
      where not o.hidden
        and (p_category is null or o.category = p_category)
        and (o.expires_at is null or o.expires_at > now())
        and (o.starts_at is null or o.starts_at <= now())
      order by o.created_at desc
      limit least(coalesce(p_limit, 60), 100)
    ) o
  );
end $$;

-- One report per network per offer; 3 reports hide it. Capped at 50 reports per
-- network per day (Phase 12) so one network cannot report every offer.
create or replace function public.mk_report(p_id uuid, p_reason text)
returns json language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform public.mk_limit('report', 50);
  insert into public.market_offer_reports (offer_id, reporter_hash, reason)
  values (p_id, public.mk_caller(), left(coalesce(p_reason, ''), 200))
  on conflict do nothing;
  select count(*) into n from public.market_offer_reports where offer_id = p_id;
  update public.market_offers set reports = n, hidden = (n >= 3) where id = p_id;
  return json_build_object('reported', true);
end $$;

-- Admin path (Phase 11, owner key since 30 Nov 2026): the insert / moderation path for
-- the owner dashboard (app/src/pages/MarketAdmin.jsx). The app has no Supabase Auth
-- login, so these functions stay executable by anon (PostgREST could not reach them
-- otherwise), but every one of them first checks the OWNER KEY with mk_admin_ok() and
-- does nothing without it. The public anon key shipped in the app is not enough.
-- What this is NOT: a login. The owner key is one shared secret typed into the
-- dashboard; anyone who learns it can moderate until the owner sets a new one with
-- mk_set_admin_key(). There are no per-person accounts and no audit trail. The real
-- fix is Supabase Auth with an owner login and authenticated-only grants (follow-up).

-- Set or rotate the owner key. Run in the Supabase SQL editor only: never granted to
-- anon/authenticated. Stores only the sha256 of the key.
create or replace function public.mk_set_admin_key(p_key text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_key is null or length(p_key) < 24 then
    raise exception 'The owner key must be at least 24 characters.';
  end if;
  insert into public.market_admin (id, key_hash, updated_at)
  values (true, encode(sha256(convert_to(p_key, 'UTF8')), 'hex'), now())
  on conflict (id) do update set key_hash = excluded.key_hash, updated_at = now();
end $$;

-- True when p_key is the owner key. A wrong key counts toward a cap of 20 per network
-- per day (it returns false instead of raising, so the count is kept); past the cap
-- every attempt from that network is refused until tomorrow. Internal only.
create or replace function public.mk_admin_ok(p_key text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare v_hash text; v_fails int;
begin
  select l.n into v_fails from public.market_offer_limits l
    where l.caller_hash = public.mk_caller() and l.kind = 'admin-fail' and l.day = current_date;
  if coalesce(v_fails, 0) >= 20 then
    raise exception 'Too many wrong owner keys from this network today.';
  end if;
  select a.key_hash into v_hash from public.market_admin a where a.id;
  if v_hash is not null and p_key is not null and length(p_key) >= 24
     and encode(sha256(convert_to(p_key, 'UTF8')), 'hex') = v_hash then
    return true;
  end if;
  perform public.mk_limit('admin-fail', 20);
  return false;
end $$;

-- Insert one owner-entered offer. The app validates the offer with the same engine
-- rules first (validateInsertOffer); the table CHECK constraints are the second gate.
-- The id is always generated here — a client-supplied id is ignored. The source is
-- forced to Curated here (Phase 12): a caller cannot smuggle in a different source
-- name or kind, and category 'amazon' is rejected outright — an Amazon offer must
-- come from Amazon, never from the curated source. Capped at 50 inserts per
-- network per day (Phase 12). Returns the id.
create or replace function public.mk_insert(p_admin_key text, p_offer jsonb)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.mk_admin_ok(p_admin_key) then return json_build_object('error', 'not_allowed'); end if;
  if p_offer->>'category' = 'amazon' then
    raise exception 'Amazon offers must come from Amazon, not the curated source.';
  end if;
  perform public.mk_limit('insert', 50);
  -- Never trusted from the caller: verified_at (always null: no source confirmed it),
  -- fetched_at (server time), source (Curated), hidden (true until the owner approves).
  insert into public.market_offers (
    title, merchant, category, price_cents, list_price_cents, currency, url, image,
    fetched_at, expires_at, starts_at, code, verified_at,
    reward_type, reward_value, progress_current, progress_target, area,
    source_name, source_kind, hidden
  ) values (
    left(p_offer->>'title', 140), left(p_offer->>'merchant', 80), p_offer->>'category',
    nullif(p_offer->>'priceCents', '')::int, nullif(p_offer->>'listPriceCents', '')::int,
    'USD', p_offer->>'url',
    coalesce(p_offer->>'image', ''),
    now(),
    (p_offer->>'expiresAt')::timestamptz, (p_offer->>'startsAt')::timestamptz,
    p_offer->>'code', null,
    p_offer->>'rewardType', nullif(p_offer->>'rewardValue', '')::numeric,
    nullif(p_offer->'progress'->>'current', '')::int, nullif(p_offer->'progress'->>'target', '')::int,
    left(p_offer->>'area', 120),
    'Curated', 'curated', true
  ) returning id into v_id;
  return json_build_object('id', v_id, 'hidden', true);
end $$;

-- All curated offers, visible AND hidden, for the admin panel (approve / hide).
-- mk_offers only returns visible ones — the admin list needs the hidden ones too.
-- Capped at 500 reads per network per day (Phase 12), like mk_offers.
create or replace function public.mk_admin_offers(p_admin_key text)
returns json language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.mk_admin_ok(p_admin_key) then return json_build_object('error', 'not_allowed'); end if;
  perform public.mk_limit('admin-read', 500);
  return (
    select coalesce(json_agg(json_build_object(
      'id', o.id, 'title', o.title, 'merchant', o.merchant, 'category', o.category,
      'hidden', o.hidden, 'reports', o.reports, 'created_at', o.created_at
    ) order by o.created_at desc), '[]'::json)
    from (select * from public.market_offers order by created_at desc limit 100) o
  );
end $$;

-- Offers with at least one report, for the reports panel (review + hide / unhide).
-- Reasons are the distinct reasons reporters gave, newest first.
-- Capped at 500 reads per network per day (Phase 12), like mk_offers.
create or replace function public.mk_reports(p_admin_key text)
returns json language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.mk_admin_ok(p_admin_key) then return json_build_object('error', 'not_allowed'); end if;
  perform public.mk_limit('admin-read', 500);
  return (
    select coalesce(json_agg(json_build_object(
      'id', o.id, 'title', o.title, 'merchant', o.merchant, 'category', o.category,
      'hidden', o.hidden, 'reports', o.reports,
      'reasons', coalesce((select json_agg(r.reason order by r.created_at desc)
        from (select distinct on (reason) reason, created_at
          from public.market_offer_reports where offer_id = o.id) r), '[]'::json),
      'created_at', o.created_at
    ) order by o.reports desc, o.created_at desc), '[]'::json)
    from public.market_offers o where o.reports > 0
  );
end $$;

-- Hide (p_hidden true) or approve / unhide (p_hidden false) one curated offer.
-- Unhiding does not reset the report count — the owner can see it was reported.
-- Capped at 100 actions per network per day (Phase 12) so one network cannot
-- hide (or unhide) every offer in a sweep.
create or replace function public.mk_set_hidden(p_admin_key text, p_id uuid, p_hidden boolean)
returns json language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.mk_admin_ok(p_admin_key) then return json_build_object('error', 'not_allowed'); end if;
  perform public.mk_limit('set_hidden', 100);
  update public.market_offers set hidden = p_hidden, updated_at = now() where id = p_id;
  if not found then raise exception 'Offer not found'; end if;
  return json_build_object('ok', true, 'hidden', p_hidden);
end $$;

revoke all on function public.mk_caller(), public.mk_public(public.market_offers), public.mk_limit(text, integer),
  public.mk_admin_ok(text), public.mk_set_admin_key(text) from public, anon, authenticated;
revoke all on function public.mk_offers(text, integer), public.mk_report(uuid, text),
  public.mk_insert(text, jsonb), public.mk_admin_offers(text), public.mk_reports(text),
  public.mk_set_hidden(text, uuid, boolean) from public;
grant execute on function public.mk_offers(text, integer), public.mk_report(uuid, text) to anon, authenticated;
-- Executable by anon only so the dashboard can reach them; each one refuses without the owner key.
grant execute on function public.mk_insert(text, jsonb), public.mk_admin_offers(text), public.mk_reports(text), public.mk_set_hidden(text, uuid, boolean) to anon, authenticated;
