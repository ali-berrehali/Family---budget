-- Family Market curated deals (Phase 3) + coupon verification (Phase 4) + rewards
-- (Phase 7) + property area (Phase 8): read-only offer feed for the Deals Engine.
--
-- NOT APPLIED to the live Supabase project. This file only defines the interface; applying it
-- needs the owner's explicit approval (see docs/FAMILY_MARKET.md, Phase 3). No secrets or keys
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
-- insert 50, set_hidden 100, report 50, admin-read 500). The engine (app/src/market/engine.js)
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
  hidden boolean not null default false,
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

-- Per-network daily read counter (one row per network per day).
create table public.market_offer_reads (
  caller_hash text not null,
  day date not null,
  reads integer not null default 0,
  primary key (caller_hash, day)
);

-- Per-network daily action counter for the admin/report RPCs (Phase 12).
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
alter table public.market_offer_reads enable row level security;
alter table public.market_offer_limits enable row level security;
revoke all on public.market_offers from anon, authenticated;
revoke all on public.market_offer_reports from anon, authenticated;
revoke all on public.market_offer_reads from anon, authenticated;
revoke all on public.market_offer_limits from anon, authenticated;

-- Hash of the caller's network address (never stored in plain form). The LAST
-- X-Forwarded-For entry is used, not the first (Phase 12): the first entry is
-- client-supplied and trivially spoofable, while the gateway appends the real
-- client address last. This is best-effort rate-limit identity only — it is not
-- authentication (see the admin-path note below).
create or replace function public.mk_caller() returns text
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(
    nullif(trim(regexp_replace(current_setting('request.headers', true)::json->>'x-forwarded-for', '^.*,', '')), ''),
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
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_caller text := public.mk_caller();
  v_reads int;
begin
  insert into public.market_offer_reads (caller_hash, day, reads)
  values (v_caller, current_date, 1)
  on conflict (caller_hash, day) do update set reads = public.market_offer_reads.reads + 1
  returning reads into v_reads;
  if v_reads > 500 then raise exception 'Daily read limit reached. Try again tomorrow.'; end if;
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

-- Admin path (Phase 11): the managed insert / moderation path for the local owner
-- dashboard (app/src/pages/MarketAdmin.jsx). These functions are SQL only — the
-- migration is NOT applied, so nothing here runs until the owner applies it AND
-- flips VITE_MK_CURATED=1. Access model, documented not hidden: they are granted
-- exactly like mk_report (anon + authenticated), because the app has no Supabase
-- Auth login and the dashboard could not call them otherwise. Phase 12 bounds the
-- exposure without auth (per-network daily caps via mk_limit, caller identity from
-- the last X-Forwarded-For entry, source forced to Curated in mk_insert) — but the
-- RPCs remain callable by anyone holding the public anon key. True protection
-- (authenticated-only grants + an owner login) is the documented follow-up in
-- docs/MARKET_QA_SECURITY.md; the dashboard stays a LOCAL owner tool, not a
-- remote admin panel.

-- Insert one owner-entered offer. The app validates the offer with the same engine
-- rules first (validateInsertOffer); the table CHECK constraints are the second gate.
-- The id is always generated here — a client-supplied id is ignored. The source is
-- forced to Curated here (Phase 12): a caller cannot smuggle in a different source
-- name or kind, and category 'amazon' is rejected outright — an Amazon offer must
-- come from Amazon, never from the curated source. Capped at 50 inserts per
-- network per day (Phase 12). Returns the id.
create or replace function public.mk_insert(p_offer jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_offer->>'category' = 'amazon' then
    raise exception 'Amazon offers must come from Amazon, not the curated source.';
  end if;
  perform public.mk_limit('insert', 50);
  insert into public.market_offers (
    title, merchant, category, price_cents, list_price_cents, currency, url, image,
    fetched_at, expires_at, starts_at, code, verified_at,
    reward_type, reward_value, progress_current, progress_target, area,
    source_name, source_kind
  ) values (
    left(p_offer->>'title', 140), left(p_offer->>'merchant', 80), p_offer->>'category',
    nullif(p_offer->>'priceCents', '')::int, nullif(p_offer->>'listPriceCents', '')::int,
    coalesce(left(p_offer->>'currency', 3), 'USD'), p_offer->>'url',
    coalesce(p_offer->>'image', ''),
    coalesce((p_offer->>'fetchedAt')::timestamptz, now()),
    (p_offer->>'expiresAt')::timestamptz, (p_offer->>'startsAt')::timestamptz,
    p_offer->>'code', (p_offer->>'verifiedAt')::timestamptz,
    p_offer->>'rewardType', nullif(p_offer->>'rewardValue', '')::numeric,
    nullif(p_offer->'progress'->>'current', '')::int, nullif(p_offer->'progress'->>'target', '')::int,
    left(p_offer->>'area', 120),
    'Curated', 'curated'
  ) returning id into v_id;
  return json_build_object('id', v_id);
end $$;

-- All curated offers, visible AND hidden, for the admin panel (approve / hide).
-- mk_offers only returns visible ones — the admin list needs the hidden ones too.
-- Capped at 500 reads per network per day (Phase 12), like mk_offers.
create or replace function public.mk_admin_offers()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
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
create or replace function public.mk_reports()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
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
create or replace function public.mk_set_hidden(p_id uuid, p_hidden boolean)
returns json language plpgsql security definer set search_path = '' as $$
begin
  perform public.mk_limit('set_hidden', 100);
  update public.market_offers set hidden = p_hidden, updated_at = now() where id = p_id;
  if not found then raise exception 'Offer not found'; end if;
  return json_build_object('ok', true, 'hidden', p_hidden);
end $$;

revoke all on function public.mk_caller(), public.mk_public(public.market_offers), public.mk_limit(text, integer) from public, anon, authenticated;
grant execute on function public.mk_offers(text, integer), public.mk_report(uuid, text) to anon, authenticated;
grant execute on function public.mk_insert(jsonb), public.mk_admin_offers(), public.mk_reports(), public.mk_set_hidden(uuid, boolean) to anon, authenticated;
