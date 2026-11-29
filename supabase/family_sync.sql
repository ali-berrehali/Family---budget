-- Family sync: each family is identified by a secret family code shared between its members.
-- Only a SHA-256 hash of the code is stored. Tables are closed to direct API access (RLS on, no policies);
-- all access goes through the security-definer functions below, which require the code.
-- Applied to the Supabase project "family-budget" as migration "family_sync".

create table public.families (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  name text not null default 'Our Family',
  created_at timestamptz not null default now()
);

create table public.family_records (
  family_id uuid not null references public.families(id) on delete cascade,
  entity text not null,
  id text not null,
  data jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (family_id, entity, id)
);
create index family_records_family_updated_idx on public.family_records (family_id, updated_at);

alter table public.families enable row level security;
alter table public.family_records enable row level security;
revoke all on public.families from anon, authenticated;
revoke all on public.family_records from anon, authenticated;

create or replace function public.fb_hash(p_code text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'UTF8')), 'hex');
$$;

create or replace function public.fb_family_id(p_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.families where code_hash = public.fb_hash(p_code);
$$;

-- Create a family. The client generates a random code (at least 16 letters/digits).
create or replace function public.fb_create_family(p_code text, p_name text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if length(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')) < 16 then
    raise exception 'Family code is too short';
  end if;
  insert into public.families (code_hash, name)
  values (public.fb_hash(p_code), left(coalesce(nullif(trim(p_name), ''), 'Our Family'), 80))
  returning id into v_id;
  return json_build_object('id', v_id, 'name', left(coalesce(nullif(trim(p_name), ''), 'Our Family'), 80));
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
    'server_time', clock_timestamp());
end $$;

-- Changes since a point in time (null = everything).
create or replace function public.fb_pull(p_code text, p_since timestamptz default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid := public.fb_family_id(p_code);
begin
  if v_id is null then raise exception 'No family found for that code'; end if;
  return json_build_object(
    'server_time', clock_timestamp(),
    'rows', coalesce((
      select json_agg(json_build_object('entity', r.entity, 'id', r.id, 'data', r.data, 'deleted', r.deleted, 'updated_at', r.updated_at) order by r.updated_at)
      from public.family_records r
      where r.family_id = v_id and (p_since is null or r.updated_at > p_since)
    ), '[]'::json));
end $$;

-- Upsert a batch of records: [{entity, id, data, deleted}]. Last write wins.
create or replace function public.fb_push(p_code text, p_rows jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare v_id uuid := public.fb_family_id(p_code); v_count int;
begin
  if v_id is null then raise exception 'No family found for that code'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1000 then
    raise exception 'Send between 0 and 1000 rows';
  end if;
  insert into public.family_records as r (family_id, entity, id, data, deleted, updated_at)
  select v_id, left(x->>'entity', 40), left(x->>'id', 120),
         case when coalesce((x->>'deleted')::boolean, false) then null else x->'data' end,
         coalesce((x->>'deleted')::boolean, false), clock_timestamp()
  from jsonb_array_elements(p_rows) x
  where coalesce(x->>'entity', '') <> '' and coalesce(x->>'id', '') <> ''
  on conflict (family_id, entity, id) do update
    set data = excluded.data, deleted = excluded.deleted, updated_at = excluded.updated_at;
  get diagnostics v_count = row_count;
  return json_build_object('saved', v_count, 'server_time', clock_timestamp());
end $$;

create or replace function public.fb_rename_family(p_code text, p_name text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_id uuid := public.fb_family_id(p_code);
begin
  if v_id is null then raise exception 'No family found for that code'; end if;
  update public.families set name = left(coalesce(nullif(trim(p_name), ''), name), 80) where id = v_id;
  return json_build_object('ok', true);
end $$;

revoke all on function public.fb_hash(text), public.fb_family_id(text) from public, anon, authenticated;
revoke all on function public.fb_create_family(text, text), public.fb_family_info(text), public.fb_pull(text, timestamptz), public.fb_push(text, jsonb), public.fb_rename_family(text, text) from public;
grant execute on function public.fb_create_family(text, text), public.fb_family_info(text), public.fb_pull(text, timestamptz), public.fb_push(text, jsonb), public.fb_rename_family(text, text) to anon, authenticated;
