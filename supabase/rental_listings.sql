-- Community rental listings: anyone can post a rental with photos for free; anyone can browse.
-- Tables are closed to direct API access (RLS on, no policies). All access goes through the
-- security-definer functions below. Posters manage a listing with a secret code (only its hash is stored).
-- Abuse limits: 3 new listings per network per day, 300 per day overall, auto-hide after 3 reports,
-- listings expire after 30 days unless renewed.
-- Applied to the Supabase project "family-budget" as migration "rental_listings".

create table public.rental_listings (
  id uuid primary key default gen_random_uuid(),
  edit_hash text not null,
  poster_hash text not null,
  title text not null,
  price_cents integer not null check (price_cents between 10000 and 5000000),
  beds smallint not null check (beds between 0 and 10),
  baths numeric(3,1) not null default 1 check (baths between 0 and 10),
  address text not null,
  city text not null default '',
  state text not null default '',
  zip text not null default '',
  lat double precision not null check (lat between 17 and 72),
  lon double precision not null check (lon between -180 and -60),
  description text not null default '',
  contact_phone text not null default '',
  contact_email text not null default '',
  photos text[] not null default '{}',
  pets boolean not null default false,
  reports integer not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index rental_listings_geo_idx on public.rental_listings (lat, lon) where not hidden;
create index rental_listings_poster_idx on public.rental_listings (poster_hash, created_at);

create table public.rental_reports (
  listing_id uuid not null references public.rental_listings(id) on delete cascade,
  reporter_hash text not null,
  reason text not null default '',
  created_at timestamptz not null default now(),
  primary key (listing_id, reporter_hash)
);

alter table public.rental_listings enable row level security;
alter table public.rental_reports enable row level security;
revoke all on public.rental_listings from anon, authenticated;
revoke all on public.rental_reports from anon, authenticated;

-- Hash of the caller's network address (never stored in plain form).
create or replace function public.rl_caller() returns text
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(
    nullif(trim(split_part(current_setting('request.headers', true)::json->>'x-forwarded-for', ',', 1)), ''),
    'unknown') || ':rl', 'UTF8')), 'hex');
$$;

create or replace function public.rl_miles(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision)
returns double precision language sql immutable set search_path = '' as $$
  select 2 * 3958.8 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2)));
$$;

-- Public shape of a listing (no hashes, no report counts).
create or replace function public.rl_public(l public.rental_listings, p_lat double precision, p_lon double precision)
returns json language sql stable set search_path = '' as $$
  select json_build_object(
    'id', l.id, 'title', l.title, 'price_cents', l.price_cents, 'beds', l.beds, 'baths', l.baths,
    'address', l.address, 'city', l.city, 'state', l.state, 'zip', l.zip, 'lat', l.lat, 'lon', l.lon,
    'description', l.description, 'contact_phone', l.contact_phone, 'contact_email', l.contact_email,
    'photos', l.photos, 'pets', l.pets, 'created_at', l.created_at, 'expires_at', l.expires_at,
    'miles', case when p_lat is null then null else round(public.rl_miles(p_lat, p_lon, l.lat, l.lon)::numeric, 2) end);
$$;

-- Validate and clean the editable fields. Raises a readable error on bad input.
create or replace function public.rl_clean(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_photos text[];
  v_phone text := left(trim(coalesce(p->>'contact_phone', '')), 30);
  v_email text := left(trim(coalesce(p->>'contact_email', '')), 120);
begin
  if length(trim(coalesce(p->>'title', ''))) < 3 then raise exception 'Add a short title'; end if;
  if length(trim(coalesce(p->>'address', ''))) < 5 then raise exception 'Add the address'; end if;
  if v_phone = '' and v_email = '' then raise exception 'Add a phone number or email so renters can reach you'; end if;
  if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That email does not look right'; end if;
  select coalesce(array_agg(x), '{}') into v_photos
  from (select jsonb_array_elements_text(coalesce(p->'photos', '[]'::jsonb)) x limit 8) s
  where x ~ '^u/[A-Za-z0-9-]{8,64}\.(jpg|webp)$';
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

-- Search near a point (miles), newest first within the radius.
create or replace function public.rl_search(p_lat double precision, p_lon double precision, p_radius double precision default 15,
  p_max_price integer default null, p_min_beds integer default 0, p_limit integer default 60)
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(public.rl_public(l, p_lat, p_lon) order by l.created_at desc), '[]'::json)
  from (
    select * from public.rental_listings l
    where not l.hidden and l.expires_at > now()
      and l.lat between p_lat - least(p_radius, 50) / 69.0 and p_lat + least(p_radius, 50) / 69.0
      and l.lon between p_lon - least(p_radius, 50) / (69.0 * greatest(cos(radians(p_lat)), 0.2))
                    and p_lon + least(p_radius, 50) / (69.0 * greatest(cos(radians(p_lat)), 0.2))
      and (p_max_price is null or l.price_cents <= p_max_price)
      and l.beds >= coalesce(p_min_beds, 0)
      and public.rl_miles(p_lat, p_lon, l.lat, l.lon) <= least(p_radius, 50)
    order by l.created_at desc
    limit least(coalesce(p_limit, 60), 100)
  ) l;
$$;

-- Fetch specific listings (for "My listings"), including hidden/expired ones the caller owns.
create or replace function public.rl_get(p_items jsonb)
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(public.rl_public(l, null, null)::jsonb || jsonb_build_object('hidden', l.hidden, 'expired', l.expires_at <= now())), '[]'::json)
  from public.rental_listings l
  join (select (x->>'id')::uuid id, x->>'code' code from jsonb_array_elements(p_items) x limit 20) i on i.id = l.id
  where l.edit_hash = public.fb_hash(i.code);
$$;

create or replace function public.rl_create(p_code text, p_data jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare
  c jsonb;
  v_id uuid;
  v_caller text := public.rl_caller();
begin
  if length(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')) < 16 then raise exception 'Edit code is too short'; end if;
  if (select count(*) from public.rental_listings where poster_hash = v_caller and created_at > now() - interval '1 day') >= 3 then
    raise exception 'You can post up to 3 rentals a day. Try again tomorrow.';
  end if;
  if (select count(*) from public.rental_listings where created_at > now() - interval '1 day') >= 300 then
    raise exception 'Too many new rentals today. Try again tomorrow.';
  end if;
  c := public.rl_clean(p_data);
  insert into public.rental_listings (edit_hash, poster_hash, title, price_cents, beds, baths, address, city, state, zip, lat, lon,
    description, contact_phone, contact_email, photos, pets)
  values (public.fb_hash(p_code), v_caller, c->>'title', (c->>'price_cents')::int, (c->>'beds')::smallint, (c->>'baths')::numeric,
    c->>'address', c->>'city', c->>'state', c->>'zip', (c->>'lat')::float8, (c->>'lon')::float8,
    c->>'description', c->>'contact_phone', c->>'contact_email',
    array(select jsonb_array_elements_text(c->'photos')), (c->>'pets')::boolean)
  returning id into v_id;
  return json_build_object('id', v_id);
end $$;

create or replace function public.rl_update(p_id uuid, p_code text, p_data jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare c jsonb;
begin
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

-- Renew for another 30 days.
create or replace function public.rl_renew(p_id uuid, p_code text)
returns json language plpgsql security definer set search_path = '' as $$
begin
  update public.rental_listings set expires_at = now() + interval '30 days', updated_at = now()
  where id = p_id and edit_hash = public.fb_hash(p_code);
  if not found then raise exception 'Listing not found'; end if;
  return json_build_object('id', p_id);
end $$;

create or replace function public.rl_delete(p_id uuid, p_code text)
returns json language plpgsql security definer set search_path = '' as $$
begin
  delete from public.rental_listings where id = p_id and edit_hash = public.fb_hash(p_code);
  if not found then raise exception 'Listing not found'; end if;
  return json_build_object('deleted', true);
end $$;

-- One report per network per listing; 3 reports hide it.
create or replace function public.rl_report(p_id uuid, p_reason text)
returns json language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.rental_reports (listing_id, reporter_hash, reason)
  values (p_id, public.rl_caller(), left(coalesce(p_reason, ''), 200))
  on conflict do nothing;
  select count(*) into n from public.rental_reports where listing_id = p_id;
  update public.rental_listings set reports = n, hidden = (n >= 3) where id = p_id;
  return json_build_object('reported', true);
end $$;

revoke all on function public.rl_caller(), public.rl_miles(double precision, double precision, double precision, double precision),
  public.rl_public(public.rental_listings, double precision, double precision), public.rl_clean(jsonb) from public, anon, authenticated;
grant execute on function public.rl_search(double precision, double precision, double precision, integer, integer, integer),
  public.rl_get(jsonb), public.rl_create(text, jsonb), public.rl_update(uuid, text, jsonb), public.rl_renew(uuid, text),
  public.rl_delete(uuid, text), public.rl_report(uuid, text) to anon, authenticated;

-- Photo storage: public read; anyone may upload small JPEG/WebP files under u/. No updates or deletes from the app.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 700000, array['image/jpeg', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 700000, allowed_mime_types = array['image/jpeg', 'image/webp'];

create policy "listing photos upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'listing-photos' and name ~ '^u/[A-Za-z0-9-]{8,64}\.(jpg|webp)$');
