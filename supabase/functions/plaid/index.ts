// Supabase Edge Function entry point. All logic lives in handler.js (plain JS so it can be tested with Node).
import { handle } from './handler.js';

Deno.serve((req: Request) => handle(req, { env: Deno.env.toObject(), fetch }));
