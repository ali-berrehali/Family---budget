-- Family Market owner sign-in (O-3): real owner accounts replace the shared owner key.
--
-- Follow-up migration, applied ON TOP OF the live "market_offers" migration
-- (supabase/market_offers.sql). NOT APPLIED to the live Supabase project. Applying it
-- needs the owner's explicit approval. No secrets or keys are in this file.
--
-- What changes:
--   * Owners sign in with Supabase Auth (email + 6-digit code, see app/src/market/ownerAuth.js).
--     The admin RPCs read the signed-in user from the request token with auth.uid().
--   * market_owners is the allowlist. Only the owner can add or remove rows, from the
--     SQL editor (mk_add_owner / mk_remove_owner are never exposed to the API).
--   * The admin RPCs no longer take an owner key. They are revoked from anon and
--     granted to authenticated only, and each one refuses a signed-in user who is not
--     on the allowlist, or who signed in anonymously.
--   * Every change (insert, approve, hide, owner added/removed) and every refused
--     attempt by a signed-in non-owner is written to market_audit in the same
--     transaction as the change. market_audit is append-only.
--   * The owner-key gate is removed: mk_admin_ok, mk_set_admin_key and market_admin
--     are dropped. (The key was never set on the live project, so nothing is lost.)
--   * mk_offers and mk_report (the public feed and reports) are not touched.
--
-- Supabase settings the owner sets in the dashboard (all free):
--   Authentication > Sign In / Providers > Email: on; "Allow new users to sign up": OFF;
--   anonymous sign-ins: OFF; Email OTP expiration: 600 seconds.
--   Authentication > Emails > Magic Link template: show {{ .Token }} (the 6-digit code).
--   Authentication > Users > Add user: the owner's email (auto-confirm). With the
--   built-in email service, codes only reach team members of the Supabase organization.
--   Then, in the SQL editor:  select public.mk_add_owner('owner@example.com');
--
-- Rollback (switches the admin path off; the public feed keeps working):
--   revoke execute on function public.mk_insert(jsonb), public.mk_admin_offers(),
--     public.mk_reports(), public.mk_set_hidden(uuid, boolean),
--     public.mk_admin_audit(integer) from authenticated;

-- ---------- Retire the owner-key gate ----------
drop function if exists public.mk_insert(text, jsonb);
drop function if exists public.mk_admin_offers(text);
drop function if exists public.mk_reports(text);
drop function if exists public.mk_set_hidden(text, uuid, boolean);
drop function if exists public.mk_admin_ok(text);
drop function if exists public.mk_set_admin_key(text);
drop table if exists public.market_admin;

-- ---------- Owner allowlist ----------
create table public.market_owners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  added_at timestamptz not null default now()
);
alter table public.market_owners enable row level security;
revoke all on public.market_owners from public, anon, authenticated;

-- ---------- Audit log (append-only) ----------
-- No foreign key to auth.users on purpose: history stays when an account is deleted.
create table public.market_audit (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor_id uuid,                     -- null when done in the SQL editor
  actor_email text not null default '',
  action text not null check (action in ('insert', 'approve', 'hide', 'owner_added', 'owner_removed', 'denied')),
  offer_id uuid,
  detail jsonb not null default '{}'::jsonb
);
create index market_audit_at_idx on public.market_audit (at desc);
alter table public.market_audit enable row level security;
revoke all on public.market_audit from public, anon, authenticated;
revoke all on sequence public.market_audit_id_seq from public, anon, authenticated;

create or replace function public.mk_audit_readonly() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'market_audit is append-only.';
end $$;
create trigger market_audit_no_update before update or delete on public.market_audit
  for each row execute function public.mk_audit_readonly();
create trigger market_audit_no_truncate before truncate on public.market_audit
  for each statement execute function public.mk_audit_readonly();

-- Daily cap per owner account (the old caps were per network). Same counter table
-- as mk_limit; the key is a hash of the account id, never the id itself.
create or replace function public.mk_limit_owner(p_uid uuid, p_kind text, p_max integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  insert into public.market_offer_limits (caller_hash, kind, day, n)
  values (encode(sha256(convert_to(p_uid::text || ':mk-owner', 'UTF8')), 'hex'), p_kind, current_date, 1)
  on conflict (caller_hash, kind, day) do update set n = public.market_offer_limits.n + 1
  returning n into v_n;
  if v_n > p_max then raise exception 'Daily limit reached for %.', p_kind; end if;
end $$;

-- The signed-in owner's account id, or null when the caller is not an owner.
-- Refused: no signed-in user, an anonymous sign-in, or a user not on the allowlist.
-- A signed-in non-owner's attempt is logged as 'denied' (at most 20 a day per
-- account, so the log cannot be flooded). Internal only.
create or replace function public.mk_owner(p_action text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_claims jsonb := auth.jwt();
begin
  if v_uid is null then return null; end if;
  if coalesce((v_claims->>'is_anonymous')::boolean, false) then return null; end if;
  if exists (select 1 from public.market_owners o where o.user_id = v_uid) then return v_uid; end if;
  perform public.mk_limit_owner(v_uid, 'denied', 20);
  insert into public.market_audit (actor_id, actor_email, action, detail)
  values (v_uid, coalesce(v_claims->>'email', ''), 'denied', jsonb_build_object('tried', p_action));
  return null;
end $$;

create or replace function public.mk_owner_email(p_uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select o.email from public.market_owners o where o.user_id = p_uid), '');
$$;

-- ---------- Owner management (SQL editor only) ----------
-- The account must exist first (Authentication > Users > Add user).
create or replace function public.mk_add_owner(p_email text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid; v_email text;
begin
  select u.id, u.email into v_uid, v_email from auth.users u where lower(u.email) = lower(trim(p_email));
  if v_uid is null then
    raise exception 'No account with that email. Add the user in Authentication > Users first.';
  end if;
  insert into public.market_owners (user_id, email) values (v_uid, v_email)
  on conflict (user_id) do nothing;
  if found then
    insert into public.market_audit (actor_id, action, detail)
    values (auth.uid(), 'owner_added', jsonb_build_object('email', v_email));
  end if;
end $$;

create or replace function public.mk_remove_owner(p_email text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_email text;
begin
  delete from public.market_owners o where lower(o.email) = lower(trim(p_email)) returning o.email into v_email;
  if v_email is null then raise exception 'That email is not a Market owner.'; end if;
  insert into public.market_audit (actor_id, action, detail)
  values (auth.uid(), 'owner_removed', jsonb_build_object('email', v_email));
end $$;

-- ---------- Admin RPCs (signed-in owners only) ----------
-- Same rules as before (see market_offers.sql): the id is generated here, the source
-- is forced to Curated, verified_at is null, fetched_at is server time, new offers
-- start hidden, and category 'amazon' is refused. 50 inserts per owner per day.
create or replace function public.mk_insert(p_offer jsonb)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid; v_id uuid;
begin
  v_uid := public.mk_owner('insert');
  if v_uid is null then return json_build_object('error', 'not_allowed'); end if;
  if p_offer->>'category' = 'amazon' then
    raise exception 'Amazon offers must come from Amazon, not the curated source.';
  end if;
  perform public.mk_limit_owner(v_uid, 'insert', 50);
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
  insert into public.market_audit (actor_id, actor_email, action, offer_id, detail)
  values (v_uid, public.mk_owner_email(v_uid), 'insert', v_id,
    jsonb_build_object('title', left(p_offer->>'title', 140), 'merchant', left(p_offer->>'merchant', 80)));
  return json_build_object('id', v_id, 'hidden', true);
end $$;

-- All curated offers, visible and hidden (newest 100). 500 reads per owner per day.
create or replace function public.mk_admin_offers()
returns json language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid;
begin
  v_uid := public.mk_owner('admin-read');
  if v_uid is null then return json_build_object('error', 'not_allowed'); end if;
  perform public.mk_limit_owner(v_uid, 'admin-read', 500);
  return (
    select coalesce(json_agg(json_build_object(
      'id', o.id, 'title', o.title, 'merchant', o.merchant, 'category', o.category,
      'hidden', o.hidden, 'reports', o.reports, 'created_at', o.created_at
    ) order by o.created_at desc), '[]'::json)
    from (select * from public.market_offers order by created_at desc limit 100) o
  );
end $$;

-- Offers with at least one report. 500 reads per owner per day.
create or replace function public.mk_reports()
returns json language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid;
begin
  v_uid := public.mk_owner('admin-read');
  if v_uid is null then return json_build_object('error', 'not_allowed'); end if;
  perform public.mk_limit_owner(v_uid, 'admin-read', 500);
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

-- Hide (true) or approve / unhide (false) one offer. 100 per owner per day.
create or replace function public.mk_set_hidden(p_id uuid, p_hidden boolean)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid;
begin
  v_uid := public.mk_owner(case when p_hidden then 'hide' else 'approve' end);
  if v_uid is null then return json_build_object('error', 'not_allowed'); end if;
  if p_hidden is null then raise exception 'Choose hide or approve.'; end if;
  perform public.mk_limit_owner(v_uid, 'set_hidden', 100);
  update public.market_offers set hidden = p_hidden, updated_at = now() where id = p_id;
  if not found then raise exception 'Offer not found'; end if;
  insert into public.market_audit (actor_id, actor_email, action, offer_id)
  values (v_uid, public.mk_owner_email(v_uid), case when p_hidden then 'hide' else 'approve' end, p_id);
  return json_build_object('ok', true, 'hidden', p_hidden);
end $$;

-- Newest audit entries for the dashboard's activity log (at most 200).
create or replace function public.mk_admin_audit(p_limit integer default 50)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid;
begin
  v_uid := public.mk_owner('audit-read');
  if v_uid is null then return json_build_object('error', 'not_allowed'); end if;
  perform public.mk_limit_owner(v_uid, 'admin-read', 500);
  return (
    select coalesce(json_agg(json_build_object(
      'id', a.id, 'at', a.at, 'email', a.actor_email, 'action', a.action,
      'offerId', a.offer_id, 'detail', a.detail
    ) order by a.at desc, a.id desc), '[]'::json)
    from (select * from public.market_audit order by at desc, id desc
          limit least(greatest(coalesce(p_limit, 50), 1), 200)) a
  );
end $$;

-- ---------- Grants ----------
revoke all on function public.mk_audit_readonly(), public.mk_limit_owner(uuid, text, integer),
  public.mk_owner(text), public.mk_owner_email(uuid),
  public.mk_add_owner(text), public.mk_remove_owner(text)
  from public, anon, authenticated;
revoke all on function public.mk_insert(jsonb), public.mk_admin_offers(), public.mk_reports(),
  public.mk_set_hidden(uuid, boolean), public.mk_admin_audit(integer) from public, anon;
grant execute on function public.mk_insert(jsonb), public.mk_admin_offers(), public.mk_reports(),
  public.mk_set_hidden(uuid, boolean), public.mk_admin_audit(integer) to authenticated;
