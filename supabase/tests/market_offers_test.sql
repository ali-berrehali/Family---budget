-- Runs supabase/market_offers.sql against a throwaway Postgres and checks the blocker
-- fixes. Never run against the live project. Used by .github/workflows/security-tests.yml:
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/market_offers_setup.sql \
--        -f supabase/market_offers.sql -f supabase/tests/market_offers_test.sql
-- Every check raises (and fails the run) when it does not hold.
\set ON_ERROR_STOP 1

create or replace function pg_temp.ok(p_cond boolean, p_name text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'FAIL  %', p_name; end if;
  raise notice 'PASS  %', p_name;
end $$;

-- Owner sets the key in the SQL editor (as the database owner, not anon).
select public.mk_set_admin_key('owner-secret-key-for-tests-0123456789');
select pg_temp.ok((select count(*) = 1 from public.market_admin), 'owner key stored once');
select pg_temp.ok((select key_hash <> 'owner-secret-key-for-tests-0123456789' from public.market_admin), 'only the hash is stored');
do $$ begin
  perform public.mk_set_admin_key('too-short');
  raise exception 'FAIL  a short owner key is refused';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'PASS  a short owner key is refused';
end $$;

-- Everything below runs as the public anon role, like the app does.
set role anon;
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.7"}', false);

-- 1. mk_offers works (it used to fail: INSERT in a STABLE function).
select pg_temp.ok(public.mk_offers()::text = '[]', 'mk_offers works for anon and returns [] when empty');

-- 2. Admin calls without the owner key do nothing.
select pg_temp.ok(public.mk_insert(null, '{"title":"x","merchant":"y","category":"deals","url":"https://a.example/"}')->>'error' = 'not_allowed', 'mk_insert refuses with no owner key');
select pg_temp.ok(public.mk_insert('wrong-key-wrong-key-wrong-key', '{"title":"x","merchant":"y","category":"deals","url":"https://a.example/"}')->>'error' = 'not_allowed', 'mk_insert refuses a wrong owner key');
select pg_temp.ok(public.mk_admin_offers(null)->>'error' = 'not_allowed', 'mk_admin_offers refuses with no owner key');
select pg_temp.ok(public.mk_reports(null)->>'error' = 'not_allowed', 'mk_reports refuses with no owner key');
select pg_temp.ok(public.mk_set_hidden(null, gen_random_uuid(), false)->>'error' = 'not_allowed', 'mk_set_hidden refuses with no owner key');

-- 3. With the owner key: the offer starts hidden, caller verifiedAt/fetchedAt/source are ignored.
select set_config('mk.id', public.mk_insert('owner-secret-key-for-tests-0123456789',
  '{"title":"Kids rain boots","merchant":"Shoe Store","category":"coupons","code":"RAIN10","url":"https://shop.example/boots",
    "verifiedAt":"2026-11-30T23:00:00Z","fetchedAt":"2020-01-01T00:00:00Z","sourceName":"Amazon","sourceKind":"amazon","expiresAt":"2099-01-01T00:00:00Z"}')->>'id', false);
select pg_temp.ok(current_setting('mk.id') is not null, 'mk_insert with the owner key returns an id');
select pg_temp.ok(public.mk_offers()::text = '[]', 'a new offer starts hidden (not in mk_offers)');
select pg_temp.ok((public.mk_admin_offers('owner-secret-key-for-tests-0123456789')->0->>'hidden')::boolean, 'admin list shows the new offer as hidden');
select pg_temp.ok((public.mk_set_hidden('owner-secret-key-for-tests-0123456789', current_setting('mk.id')::uuid, false)->>'ok')::boolean, 'owner approves the offer');
select pg_temp.ok(json_array_length(public.mk_offers()) = 1, 'the approved offer is public');
select pg_temp.ok(public.mk_offers()->0->>'verifiedAt' is null, 'caller verifiedAt is ignored (null)');
select pg_temp.ok((public.mk_offers()->0->>'fetchedAt')::timestamptz > now() - interval '1 minute', 'caller fetchedAt is ignored (server time)');
select pg_temp.ok(public.mk_offers()->0->'source'->>'name' = 'Curated', 'source is forced to Curated');

select pg_temp.ok((public.mk_report(current_setting('mk.id')::uuid, 'test')->>'reported')::boolean, 'anon can still report an offer');

-- 4. Anon still cannot touch the tables or the internal functions.
do $$ begin
  perform 1 from public.market_offers;
  raise exception 'FAIL  anon cannot read market_offers directly';
exception when insufficient_privilege then raise notice 'PASS  anon cannot read market_offers directly'; end $$;
do $$ begin
  perform 1 from public.market_admin;
  raise exception 'FAIL  anon cannot read the owner key hash';
exception when insufficient_privilege then raise notice 'PASS  anon cannot read the owner key hash'; end $$;
do $$ begin
  perform public.mk_set_admin_key('attacker-key-attacker-key-attacker');
  raise exception 'FAIL  anon cannot set the owner key';
exception when insufficient_privilege then raise notice 'PASS  anon cannot set the owner key'; end $$;

-- 5. Wrong owner keys are capped per network per day (5 used above, 15 more allowed).
do $$ declare i int; begin
  for i in 1..15 loop perform public.mk_admin_offers('guess-guess-guess-guess-' || i); end loop;
  begin
    perform public.mk_admin_offers('owner-secret-key-for-tests-0123456789');
    raise exception 'FAIL  after 20 wrong keys the network is blocked for the day';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS  after 20 wrong keys the network is blocked for the day';
  end;
end $$;
select set_config('request.headers', '{"x-forwarded-for":"198.51.100.9"}', false);
select pg_temp.ok(json_array_length(public.mk_admin_offers('owner-secret-key-for-tests-0123456789')) = 1, 'another network with the right key still works');

reset role;
\echo 'All market_offers SQL checks passed'
