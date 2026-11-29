// Housekeeping for community rentals. The app pings this now and then (no input, no secrets needed).
// The database decides whether it is time to run (at most every 30 minutes) and returns photos that no
// current listing uses; they are deleted here through the Storage API, because Supabase does not allow
// deleting storage files with SQL.
const BUCKET = 'listing-photos';

Deno.serve(async (req: Request) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info',
  };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const done = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (!url || !key) return done({ ok: false }, 500);
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  try {
    const r = await fetch(`${url}/rest/v1/rpc/rl_maintenance`, { method: 'POST', headers, body: JSON.stringify({ p_limit: 200 }) });
    if (!r.ok) return done({ ok: false }, 502);
    const out = await r.json();
    const orphans: string[] = Array.isArray(out?.orphans) ? out.orphans.filter((n: unknown) => typeof n === 'string' && /^u\/[A-Za-z0-9-]{8,64}\.(jpg|webp)$/.test(n)) : [];
    let removed = 0;
    if (orphans.length) {
      const d = await fetch(`${url}/storage/v1/object/${BUCKET}`, { method: 'DELETE', headers, body: JSON.stringify({ prefixes: orphans }) });
      if (d.ok) removed = orphans.length;
    }
    return done({ ok: true, ran: !out?.skipped, removed });
  } catch {
    return done({ ok: false }, 500);
  }
});
