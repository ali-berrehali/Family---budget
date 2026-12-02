-- Runs supabase/market_owner_auth.sql on top of market_offers.sql (the live order) and
-- checks the owner sign-in rules. Never run against the live project. Used by
-- .github/workflows/security-tests.yml after market_offers_test.sql, in the same database.
-- Every check raises (and fails the run) when it does not hold.
\set ON_ERROR_STOP 1

create or replace function pg_temp.ok(p_cond boolean, p_name text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'FAIL  %', p_name; end if;
  raise notice 'PASS  %', p_name;
end $$;

-- Sign in as a test user: what PostgREST does with a verified access token.
create or replace function pg_temp.as_user(p_id uuid, p_email text, p_anon boolean default false)
returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'email', p_email, 'role', 'authenticated', 'is_anonymous', p_anon)::text, false);
$$;

-- Test accounts (the owner adds real ones in Authentication > Users).
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'owner@example.com'),
  ('22222222-2222-4222-8222-222222222222', 'someone@example.com');
insert into auth.users (id, email, is_anonymous) values ('33333333-3333-4333-8333-333333333333', null, true);

-- 1. The owner-key gate is gone.
select pg_temp.ok(to_regclass('public.market_admin') is null, 'market_admin table is dropped');
select pg_temp.ok(to_regprocedure('public.mk_admin_ok(text)') is null, 'mk_admin_ok is dropped');
select pg_temp.ok(to_regprocedure('public.mk_set_admin_key(text)') is null, 'mk_set_admin_key is dropped');
select pg_temp.ok(to_regprocedure('public.mk_insert(text, jsonb)') is null, 'the key version of mk_insert is dropped');
select pg_temp.ok(to_regprocedure('public.mk_set_hidden(text, uuid, boolean)') is null, 'the key version of mk_set_hidden is dropped');

-- 2. Owner management from the SQL editor.
select public.mk_add_owner('Owner@Example.com');
select public.mk_add_owner('owner@example.com'); -- twice: no duplicate, no second log row
select pg_temp.ok((select count(*) = 1 from public.market_owners), 'owner added once (email match ignores case)');
select pg_temp.ok((select count(*) = 1 from public.market_audit where action = 'owner_added'), 'owner_added logged once');
do $$ begin
  perform public.mk_add_owner('nobody@example.com');
  raise exception 'FAIL  adding an email with no account is refused';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'PASS  adding an email with no account is refused';
end $$;

-- 3. anon (the public app key, no sign-in) cannot call any admin RPC at all.
set role anon;
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.50"}', false);
select set_config('request.jwt.claims', '', false);
do $$ begin
  perform public.mk_admin_offers();
  raise exception 'FAIL  anon cannot execute mk_admin_offers';
exception when insufficient_privilege then raise notice 'PASS  anon cannot execute mk_admin_offers'; end $$;
do $$ begin
  perform public.mk_insert('{"title":"x","merchant":"y","category":"deals","url":"https://a.example/"}');
  raise exception 'FAIL  anon cannot execute mk_insert';
exception when insufficient_privilege then raise notice 'PASS  anon cannot execute mk_insert'; end $$;
do $$ begin
  perform public.mk_set_hidden(gen_random_uuid(), true);
  raise exception 'FAIL  anon cannot execute mk_set_hidden';
exception when insufficient_privilege then raise notice 'PASS  anon cannot execute mk_set_hidden'; end $$;
do $$ begin
  perform public.mk_reports();
  raise exception 'FAIL  anon cannot execute mk_reports';
exception when insufficient_privilege then raise notice 'PASS  anon cannot execute mk_reports'; end $$;
do $$ begin
  perform public.mk_admin_audit(10);
  raise exception 'FAIL  anon cannot execute mk_admin_audit';
exception when insufficient_privilege then raise notice 'PASS  anon cannot execute mk_admin_audit'; end $$;
-- The public feed still works for anon.
select pg_temp.ok(json_typeof(public.mk_offers()) = 'array', 'mk_offers still works for anon');
reset role;

-- 4. Signed in but not an owner: refused, and the attempt is logged.
set role authenticated;
select pg_temp.as_user('22222222-2222-4222-8222-222222222222', 'someone@example.com');
select pg_temp.ok(public.mk_admin_offers()->>'error' = 'not_allowed', 'a signed-in non-owner is refused (list)');
select pg_temp.ok(public.mk_insert('{"title":"x","merchant":"y","category":"deals","url":"https://a.example/"}')->>'error' = 'not_allowed', 'a signed-in non-owner is refused (insert)');
select pg_temp.ok(public.mk_admin_audit(10)->>'error' = 'not_allowed', 'a signed-in non-owner cannot read the audit log');

-- 5. Anonymous sign-in is refused even if that account were on the list.
select pg_temp.as_user('33333333-3333-4333-8333-333333333333', '', true);
select pg_temp.ok(public.mk_admin_offers()->>'error' = 'not_allowed', 'an anonymous sign-in is refused');

-- 6. A token for the owner's id but marked anonymous is refused too.
select pg_temp.as_user('11111111-1111-4111-8111-111111111111', 'owner@example.com', true);
select pg_temp.ok(public.mk_admin_offers()->>'error' = 'not_allowed', 'an owner id with an anonymous token is refused');

-- 7. The signed-in owner can insert, approve and hide; each change is logged once.
select pg_temp.as_user('11111111-1111-4111-8111-111111111111', 'owner@example.com');
select set_config('mk.id2', public.mk_insert(
  '{"title":"Winter jackets","merchant":"Coat Shop","category":"deals","url":"https://coats.example/sale",
    "priceCents":4999,"listPriceCents":7999,"verifiedAt":"2026-12-01T00:00:00Z"}')->>'id', false);
select pg_temp.ok(current_setting('mk.id2') <> '', 'owner insert returns an id');
select pg_temp.ok(not exists (select 1 from json_array_elements(public.mk_offers()) e where e->>'id' = current_setting('mk.id2')), 'the new offer starts hidden');
select pg_temp.ok((public.mk_set_hidden(current_setting('mk.id2')::uuid, false)->>'ok')::boolean, 'owner approves the offer');
select pg_temp.ok(exists (select 1 from json_array_elements(public.mk_offers()) e where e->>'id' = current_setting('mk.id2')), 'the approved offer is public');
select pg_temp.ok((public.mk_set_hidden(current_setting('mk.id2')::uuid, true)->>'hidden')::boolean, 'owner hides the offer');
select pg_temp.ok(json_array_length(public.mk_reports()) >= 0, 'owner can read reports');
do $$ begin
  perform public.mk_insert('{"title":"x","merchant":"Amazon","category":"amazon","url":"https://a.example/"}');
  raise exception 'FAIL  amazon category is refused for curated inserts';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'PASS  amazon category is refused for curated inserts';
end $$;

-- The activity log, newest first, with who did what.
select pg_temp.ok(public.mk_admin_audit(3)->0->>'action' = 'hide', 'audit: newest entry is the hide');
select pg_temp.ok(public.mk_admin_audit(3)->1->>'action' = 'approve', 'audit: then the approve');
select pg_temp.ok(public.mk_admin_audit(3)->2->>'action' = 'insert', 'audit: then the insert');
select pg_temp.ok(public.mk_admin_audit(3)->0->>'email' = 'owner@example.com', 'audit: entries name the owner');
select pg_temp.ok(public.mk_admin_audit(3)->2->'detail'->>'title' = 'Winter jackets', 'audit: insert records the title');
select pg_temp.ok(json_array_length(public.mk_admin_audit(500)) <= 200, 'audit read is capped at 200');
reset role;

select pg_temp.ok((select count(*) = 1 from public.market_audit where action = 'insert'), 'exactly one insert row');
select pg_temp.ok((select count(*) = 1 from public.market_audit where action = 'approve'), 'exactly one approve row');
select pg_temp.ok((select count(*) = 1 from public.market_audit where action = 'hide'), 'exactly one hide row');
select pg_temp.ok((select count(*) = 3 from public.market_audit where action = 'denied'), 'three denied rows for the signed-in non-owner (anonymous tokens are refused before logging)');

-- 8. The audit log is append-only, even for the database owner.
do $$ begin
  update public.market_audit set action = 'insert' where action = 'hide';
  raise exception 'FAIL  audit rows cannot be updated';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'PASS  audit rows cannot be updated';
end $$;
do $$ begin
  delete from public.market_audit;
  raise exception 'FAIL  audit rows cannot be deleted';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'PASS  audit rows cannot be deleted';
end $$;
do $$ begin
  truncate public.market_audit;
  raise exception 'FAIL  the audit log cannot be truncated';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'PASS  the audit log cannot be truncated';
end $$;

-- 9. Nobody signed in can read the tables or call the internal helpers directly.
set role authenticated;
select pg_temp.as_user('11111111-1111-4111-8111-111111111111', 'owner@example.com');
do $$ begin
  perform 1 from public.market_audit;
  raise exception 'FAIL  even an owner cannot read market_audit directly';
exception when insufficient_privilege then raise notice 'PASS  even an owner cannot read market_audit directly'; end $$;
do $$ begin
  perform 1 from public.market_owners;
  raise exception 'FAIL  market_owners is closed to the API';
exception when insufficient_privilege then raise notice 'PASS  market_owners is closed to the API'; end $$;
do $$ begin
  perform public.mk_add_owner('someone@example.com');
  raise exception 'FAIL  owners cannot be added through the API';
exception when insufficient_privilege then raise notice 'PASS  owners cannot be added through the API'; end $$;
reset role;

-- 10. Removing an owner takes effect at once and is logged.
select public.mk_remove_owner('owner@example.com');
select pg_temp.ok((select count(*) = 1 from public.market_audit where action = 'owner_removed'), 'owner_removed logged');
set role authenticated;
select pg_temp.as_user('11111111-1111-4111-8111-111111111111', 'owner@example.com');
select pg_temp.ok(public.mk_admin_offers()->>'error' = 'not_allowed', 'a removed owner is refused at once');
reset role;

\echo 'All market_owner_auth SQL checks passed'
