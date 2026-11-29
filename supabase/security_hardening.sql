-- Security hardening (2026-11-29 audit). Applied to the Supabase project "family-budget" as migration "security_hardening".
--  * Caller identity for rate limits uses Cloudflare's cf-connecting-ip, which clients cannot fake
--    (the first x-forwarded-for entry can be set by the client, which made the per-network limits bypassable).
--  * Family sync: limits on new families per network and per day, row size, total rows per family, allowed entity names.
--  * Rentals: stricter email check, photos must be real uploads, global photo upload quota.
--  * Maintenance: list unused photos for the maintenance edge function to delete.

create table if not exists public.app_rate (
  key text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (key, window_start)
);
alter table public.app_rate enable row level security;
revoke all on public.app_rate from anon, authenticated;

-- Counts one hit for key in the current window; true while still within the limit.
create or replace function public.app_hit(p_key text, p_limit int, p_window_secs int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_secs) * p_window_secs);
  n int;
begin
  insert into public.app_rate as r (key, window_start, hits) values (p_key, w, 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into n;
  return n <= p_limit;
end $$;
revoke all on function public.app_hit(text, int, int) from public, anon, authenticated;

create or replace function public.rl_caller() returns text
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(
    nullif(trim(current_setting('request.headers', true)::json->>'cf-connecting-ip'), ''),
    nullif(trim(current_setting('request.headers', true)::json->>'x-real-ip'), ''),
    nullif(trim(split_part(current_setting('request.headers', true)::json->>'x-forwarded-for', ',', 1)), ''),
    'unknown') || ':rl', 'UTF8')), 'hex');
$$;
revoke all on function public.rl_caller() from public, anon, authenticated;

-- ---------- Family sync ----------
create or replace function public.fb_create_family(p_code text, p_name text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if length(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')) < 16 then
    raise exception 'Family code is too short';
  end if;
  if not public.app_hit('fam:' || public.rl_caller(), 10, 86400) then
    raise exception 'Too many new families from this network today. Try again tomorrow.';
  end if;
  if not public.app_hit('fam:all', 2000, 86400) then
    raise exception 'Too many new families today. Try again tomorrow.';
  end if;
  insert into public.families (code_hash, name)
  values (public.fb_hash(p_code), left(coalesce(nullif(trim(p_name), ''), 'Our Family'), 80))
  returning id into v_id;
  return json_build_object('id', v_id, 'name', left(coalesce(nullif(trim(p_name), ''), 'Our Family'), 80));
end $$;

create or replace function public.fb_push(p_code text, p_rows jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare v_id uuid := public.fb_family_id(p_code); v_count int; v_live int;
begin
  if v_id is null then raise exception 'No family found for that code'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1000 then
    raise exception 'Send between 0 and 1000 rows';
  end if;
  if not public.app_hit('push:' || v_id::text, 3000, 3600) then
    raise exception 'Too many changes this hour. Try again later.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_rows) x
             where not coalesce((x->>'deleted')::boolean, false) and length(coalesce(x->'data', 'null'::jsonb)::text) > 200000) then
    raise exception 'A record is too large';
  end if;
  insert into public.family_records as r (family_id, entity, id, data, deleted, updated_at)
  select v_id, x->>'entity', left(x->>'id', 120),
         case when coalesce((x->>'deleted')::boolean, false) then null else x->'data' end,
         coalesce((x->>'deleted')::boolean, false), clock_timestamp()
  from jsonb_array_elements(p_rows) x
  where x->>'entity' in ('Expense', 'Income', 'BankAccount', 'Kid', 'KidTransaction', 'KidGoal', 'Chore', 'PaymentMethod', 'BudgetGoal', 'FamilyGoal', 'User', 'settings')
    and coalesce(x->>'id', '') <> ''
  on conflict (family_id, entity, id) do update
    set data = excluded.data, deleted = excluded.deleted, updated_at = excluded.updated_at;
  get diagnostics v_count = row_count;
  select count(*) into v_live from public.family_records where family_id = v_id;
  if v_live > 60000 then raise exception 'This family has too many records'; end if;
  return json_build_object('saved', v_count, 'server_time', clock_timestamp());
end $$;

-- ---------- Rentals ----------
create or replace function public.rl_clean(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_photos text[];
  v_phone text := left(trim(coalesce(p->>'contact_phone', '')), 30);
  v_email text := left(trim(coalesce(p->>'contact_email', '')), 120);
begin
  if length(trim(coalesce(p->>'title', ''))) < 3 then raise exception 'Add a short title'; end if;
  if length(trim(coalesce(p->>'address', ''))) < 5 then raise exception 'Add the address'; end if;
  if v_phone = '' and v_email = '' then raise exception 'Add a phone number or email so renters can reach you'; end if;
  if v_phone <> '' and v_phone !~ '^[0-9+(). -]{7,30}$' then raise exception 'That phone number does not look right'; end if;
  if v_email <> '' and v_email !~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$' then raise exception 'That email does not look right'; end if;
  select coalesce(array_agg(x), '{}') into v_photos
  from (select jsonb_array_elements_text(coalesce(p->'photos', '[]'::jsonb)) x limit 8) s
  where x ~ '^u/[A-Za-z0-9-]{8,64}\.(jpg|webp)$'
    and exists (select 1 from storage.objects o where o.bucket_id = 'listing-photos' and o.name = s.x);
  if cardinality(v_photos) = 0 then raise exception 'Add at least one photo'; end if;
  return jsonb_build_object(
    'title', left(trim(p->>'title'), 80),
    'price_cents', (p->>'price_cents')::integer,
    'beds', coalesce((p->>'beds')::smallint, 0),
    'baths', coalesce((p->>'baths')::numeric, 1),
    'address', left(trim(p->>'address'), 160),
    'city', left(trim(coalesce(p->>'city', '')), 60),
    'state', upper(left(trim(coalesce(p->>'state', '')), 2)),
    'zip', left(trim(coalesce(p->>'zip', '')), 5),
    'lat', (p->>'lat')::double precision,
    'lon', (p->>'lon')::double precision,
    'description', left(trim(coalesce(p->>'description', '')), 1500),
    'contact_phone', v_phone,
    'contact_email', v_email,
    'photos', to_jsonb(v_photos),
    'pets', coalesce((p->>'pets')::boolean, false));
end $$;
revoke all on function public.rl_clean(jsonb) from public, anon, authenticated;

-- Edits are rate limited too (stops someone hammering a listing they own).
create or replace function public.rl_update(p_id uuid, p_code text, p_data jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare c jsonb;
begin
  if not public.app_hit('rlupd:' || public.rl_caller(), 60, 3600) then raise exception 'Too many edits. Try again later.'; end if;
  c := public.rl_clean(p_data);
  update public.rental_listings set
    title = c->>'title', price_cents = (c->>'price_cents')::int, beds = (c->>'beds')::smallint, baths = (c->>'baths')::numeric,
    address = c->>'address', city = c->>'city', state = c->>'state', zip = c->>'zip',
    lat = (c->>'lat')::float8, lon = (c->>'lon')::float8, description = c->>'description',
    contact_phone = c->>'contact_phone', contact_email = c->>'contact_email',
    photos = array(select jsonb_array_elements_text(c->'photos')), pets = (c->>'pets')::boolean, updated_at = now()
  where id = p_id and edit_hash = public.fb_hash(p_code);
  if not found then raise exception 'Listing not found'; end if;
  return json_build_object('id', p_id);
end $$;

-- One report per network per listing (network now comes from cf-connecting-ip); 3 reports hide it.
create or replace function public.rl_report(p_id uuid, p_reason text)
returns json language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not exists (select 1 from public.rental_listings where id = p_id) then raise exception 'Listing not found'; end if;
  if not public.app_hit('rlrep:' || public.rl_caller(), 30, 86400) then raise exception 'Too many reports today.'; end if;
  insert into public.rental_reports (listing_id, reporter_hash, reason)
  values (p_id, public.rl_caller(), left(coalesce(p_reason, ''), 200))
  on conflict do nothing;
  select count(*) into n from public.rental_reports where listing_id = p_id;
  update public.rental_listings set reports = n, hidden = (n >= 3) where id = p_id;
  return json_build_object('reported', true);
end $$;

-- Photo upload quota (storage policies cannot see the caller's network, so this is a global cap that keeps the
-- free storage tier from being filled by abuse; real use is far below it).
create or replace function public.rl_photo_quota_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select count(*) from storage.objects where bucket_id = 'listing-photos' and created_at > now() - interval '1 hour') < 150
     and (select count(*) from storage.objects where bucket_id = 'listing-photos' and created_at > now() - interval '1 day') < 800
     and (select count(*) from storage.objects where bucket_id = 'listing-photos') < 3000;
$$;
revoke all on function public.rl_photo_quota_ok() from public;
grant execute on function public.rl_photo_quota_ok() to anon, authenticated;

alter policy "listing photos upload" on storage.objects
  with check (bucket_id = 'listing-photos' and name ~ '^u/[A-Za-z0-9-]{8,64}\.(jpg|webp)$' and public.rl_photo_quota_ok());

-- Housekeeping, run at most every 30 minutes by the "maintenance" edge function (service role only):
-- returns photos uploaded over a day ago that no current listing uses (listings expired for over 30 days count
-- as gone), so the function can delete them through the Storage API.
create or replace function public.rl_maintenance(p_limit int default 200)
returns json language plpgsql security definer set search_path = '' as $$
begin
  if not public.app_hit('maint', 1, 1800) then return json_build_object('skipped', true, 'orphans', '[]'::json); end if;
  return json_build_object('skipped', false, 'orphans', coalesce((
    select json_agg(x.name) from (
      select o.name from storage.objects o
      where o.bucket_id = 'listing-photos' and o.created_at < now() - interval '1 day'
        and not exists (select 1 from public.rental_listings l where o.name = any(l.photos) and l.expires_at > now() - interval '30 days')
      limit least(coalesce(p_limit, 200), 500)) x), '[]'::json));
end $$;
revoke all on function public.rl_maintenance(int) from public, anon, authenticated;
grant execute on function public.rl_maintenance(int) to service_role;

-- Migration hardening_4_change_code: replace a family's code (for when it leaked).
-- Phones that still use the old code stop syncing until they join with the new one.
create or replace function public.fb_change_code(p_code text, p_new_code text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_id uuid := public.fb_family_id(p_code);
begin
  if v_id is null then raise exception 'No family found for that code'; end if;
  if length(regexp_replace(coalesce(p_new_code, ''), '[^A-Za-z0-9]', '', 'g')) < 16 then raise exception 'Family code is too short'; end if;
  if not public.app_hit('chg:' || v_id::text, 5, 86400) then raise exception 'The code was changed too many times today.'; end if;
  update public.families set code_hash = public.fb_hash(p_new_code) where id = v_id;
  return json_build_object('ok', true);
end $$;
revoke all on function public.fb_change_code(text, text) from public;
grant execute on function public.fb_change_code(text, text) to anon, authenticated;

-- Migrations hardening_5_owner / hardening_7_owner_cleanup: only the family's owner can replace the family code.
-- The phone that creates a family also makes a secret owner key (kept encrypted on that phone; the server
-- stores only its hash). fb_change_code needs it. Families made by older app versions have no owner yet:
-- the first phone that changes the code becomes the owner.
alter table public.families add column if not exists owner_hash text;

create or replace function public.fb_create_family(p_code text, p_name text, p_owner_key text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_fam json;
begin
  if length(coalesce(p_owner_key, '')) < 24 then raise exception 'Owner key is too short'; end if;
  v_fam := public.fb_create_family(p_code, p_name);
  update public.families set owner_hash = public.fb_hash(p_owner_key) where id = (v_fam->>'id')::uuid;
  return v_fam;
end $$;

create or replace function public.fb_change_code(p_code text, p_new_code text, p_owner_key text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_fam public.families;
begin
  select * into v_fam from public.families where code_hash = public.fb_hash(p_code);
  if v_fam.id is null then raise exception 'No family found for that code'; end if;
  if length(coalesce(p_owner_key, '')) < 24
     or (v_fam.owner_hash is not null and v_fam.owner_hash <> public.fb_hash(p_owner_key)) then
    raise exception 'Only the family owner can make a new code.';
  end if;
  if length(regexp_replace(coalesce(p_new_code, ''), '[^A-Za-z0-9]', '', 'g')) < 16 then raise exception 'Family code is too short'; end if;
  -- Counted only for the owner, so other members cannot use up the owner's daily changes.
  if not public.app_hit('chg:' || v_fam.id::text, 5, 86400) then raise exception 'The code was changed too many times today.'; end if;
  update public.families
     set code_hash = public.fb_hash(p_new_code), owner_hash = coalesce(owner_hash, public.fb_hash(p_owner_key))
   where id = v_fam.id;
  return json_build_object('ok', true, 'owner', true);
end $$;

-- The old two-argument version (no owner key) is turned off: it cannot prove who the owner is.
create or replace function public.fb_change_code(p_code text, p_new_code text)
returns json language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'Only the family owner can make a new code. Update the app and try again.';
end $$;

create or replace function public.fb_family_info(p_code text)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_fam public.families;
begin
  select * into v_fam from public.families where code_hash = public.fb_hash(p_code);
  if v_fam.id is null then raise exception 'No family found for that code'; end if;
  return json_build_object(
    'id', v_fam.id, 'name', v_fam.name,
    'records', (select count(*) from public.family_records r where r.family_id = v_fam.id and not r.deleted),
    'has_owner', v_fam.owner_hash is not null,
    'server_time', clock_timestamp());
end $$;

revoke all on function public.fb_create_family(text, text, text), public.fb_change_code(text, text, text) from public;
grant execute on function public.fb_create_family(text, text, text), public.fb_change_code(text, text, text) to anon, authenticated;

-- Migration hardening_8_revoke_old_change_code: the old two-argument call cannot be used at all.
revoke execute on function public.fb_change_code(text, text) from anon, authenticated, public;
