// Strava import: lets a member pull their OWN recent runs to pre-fill Log Run.
// Strava data is never stored and only ever returned to the member it belongs to.
//
// Actions (POST JSON {action, ...}):
//   status      (signed in)  -> { configured, connected }
//   start       (signed in)  -> { url }  Strava consent page, with a one-time state
//   exchange    (state)      -> { ok }   finishes the connection (no app session
//                                        needed: the one-time state identifies the member)
//   recent      (signed in)  -> { runs: [...] }   your own recent runs (limit 1-30)
//   detail      (signed in)  -> splits, best efforts, etc. for ONE of your own runs
//   disconnect  (signed in)  -> { ok }   revokes at Strava and forgets the tokens
//
// Secrets: STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET (Supabase function secrets).
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

const APP = "https://stay-in-motion.vercel.app";
const REDIRECT = `${APP}/strava`;
const STRAVA = "https://www.strava.com";
const RUN_TYPES = new Set(["Run", "TrailRun", "VirtualRun"]);

const cors = {
  "Access-Control-Allow-Origin": APP,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

type Conn = { athlete_id: number; access_token: string; refresh_token: string; expires_at: string };

async function memberFor(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await user.rpc("current_member_id");
  return error || !data ? null : (data as string);
}

async function tokenCall(params: Record<string, string>) {
  const res = await fetch(`${STRAVA}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: Deno.env.get("STRAVA_CLIENT_ID")!, client_secret: Deno.env.get("STRAVA_CLIENT_SECRET")!, ...params }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  return await res.json() as { access_token: string; refresh_token: string; expires_at: number; athlete?: { id: number } };
}

async function freshToken(sb: SupabaseClient, member: string): Promise<string | null> {
  const { data } = await sb.rpc("strava_get", { p_member: member });
  const c = (data as Conn[] | null)?.[0];
  if (!c) return null;
  if (new Date(c.expires_at).getTime() - Date.now() > 120_000) return c.access_token;
  const t = await tokenCall({ grant_type: "refresh_token", refresh_token: c.refresh_token });
  await sb.rpc("strava_save", {
    p_member: member, p_athlete: c.athlete_id, p_access: t.access_token, p_refresh: t.refresh_token,
    p_expires: new Date(t.expires_at * 1000).toISOString(), p_scope: null,
  });
  return t.access_token;
}

const MI = 1609.344, FT = 3.28084;
type Act = {
  id: number; name: string; sport_type?: string; type?: string; distance: number; moving_time: number; elapsed_time?: number;
  start_date_local: string; total_elevation_gain?: number; average_heartrate?: number; max_heartrate?: number;
  average_cadence?: number; kudos_count?: number; pr_count?: number; achievement_count?: number;
  map?: { summary_polyline?: string | null }; trainer?: boolean; athlete?: { id: number };
};
type Detail = {
  description?: string; calories?: number; device_name?: string; gear?: { name?: string };
  splits_standard?: { split: number; distance: number; moving_time: number; elevation_difference?: number; average_heartrate?: number }[];
  best_efforts?: { name: string; moving_time: number; pr_rank?: number | null }[];
};
const summary = (a: Act) => ({
  id: a.id, name: String(a.name ?? "").slice(0, 120), date: a.start_date_local.slice(0, 10), start: a.start_date_local.slice(0, 16),
  miles: Math.round((a.distance / MI) * 100) / 100, seconds: Math.round(a.moving_time), elapsed: Math.round(a.elapsed_time ?? a.moving_time),
  elev_ft: Math.round((a.total_elevation_gain ?? 0) * FT), avg_hr: a.average_heartrate ? Math.round(a.average_heartrate) : null,
  max_hr: a.max_heartrate ? Math.round(a.max_heartrate) : null, cadence: a.average_cadence ? Math.round(a.average_cadence * 2) : null,
  kudos: a.kudos_count ?? 0, prs: a.pr_count ?? 0, achievements: a.achievement_count ?? 0,
  polyline: (a.map?.summary_polyline ?? "").slice(0, 6000), indoor: !!a.trainer || (a.sport_type ?? a.type) === "VirtualRun",
});

async function stravaTrouble(sb: SupabaseClient, member: string, res: Response): Promise<Response | null> {
  if (res.ok) return null;
  if (res.status === 401) { await sb.rpc("strava_forget", { p_member: member }); return json({ error: "Strava access was removed. Connect again." }, 409); }
  if (res.status === 404) return json({ error: "That activity isn't available." }, 404);
  if (res.status === 429) return json({ error: "Strava is busy right now. Try again in a few minutes." }, 503);
  return json({ error: "Couldn't reach Strava. Retry." }, 502);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const configured = !!(Deno.env.get("STRAVA_CLIENT_ID") && Deno.env.get("STRAVA_CLIENT_SECRET"));
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let body: { action?: string; code?: string; state?: string; scope?: string; id?: unknown; limit?: unknown };
  try { body = await req.json(); } catch { return json({ error: "bad request" }, 400); }

  try {
    // Finishing the connection: identified by the one-time state, not the session.
    if (body.action === "exchange") {
      if (!configured) return json({ error: "not configured" }, 503);
      if (typeof body.code !== "string" || typeof body.state !== "string" || body.state.length > 100) return json({ error: "bad request" }, 400);
      const { data: member } = await sb.rpc("strava_take_state", { p_nonce: body.state });
      if (!member) return json({ error: "This link expired. Tap Connect Strava again." }, 400);
      const scope = typeof body.scope === "string" ? body.scope : "";
      if (!scope.split(",").some((s) => s.startsWith("activity:read"))) return json({ error: "Strava didn't share your activities. Tap Connect again and leave “View data about your activities” checked." }, 400);
      const t = await tokenCall({ grant_type: "authorization_code", code: body.code });
      await sb.rpc("strava_save", {
        p_member: member, p_athlete: t.athlete?.id ?? 0, p_access: t.access_token, p_refresh: t.refresh_token,
        p_expires: new Date(t.expires_at * 1000).toISOString(), p_scope: scope.slice(0, 200),
      });
      return json({ ok: true });
    }

    const member = await memberFor(req);
    if (!member) return json({ error: "Sign in first." }, 401);

    switch (body.action) {
      case "status": {
        const { data } = await sb.rpc("strava_get", { p_member: member });
        return json({ configured, connected: !!(data as Conn[] | null)?.length });
      }
      case "start": {
        if (!configured) return json({ error: "not configured" }, 503);
        const { data: state, error } = await sb.rpc("strava_new_state", { p_member: member });
        if (error || !state) return json({ error: "Couldn't start. Retry." }, 500);
        const u = new URL(`${STRAVA}/oauth/mobile/authorize`);
        u.search = new URLSearchParams({
          client_id: Deno.env.get("STRAVA_CLIENT_ID")!, redirect_uri: REDIRECT, response_type: "code",
          approval_prompt: "auto", scope: "read,activity:read_all", state: state as string,
        }).toString();
        return json({ url: u.toString() });
      }
      case "recent": {
        if (!configured) return json({ error: "not configured" }, 503);
        const token = await freshToken(sb, member);
        if (!token) return json({ error: "Strava isn't connected." }, 409);
        const res = await fetch(`${STRAVA}/api/v3/athlete/activities?per_page=50`, {
          headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000),
        });
        const bad = await stravaTrouble(sb, member, res);
        if (bad) return bad;
        const acts = await res.json() as Act[];
        const runs = acts
          .filter((a) => RUN_TYPES.has(a.sport_type ?? a.type ?? "") && a.distance > 0 && a.moving_time > 0)
          .slice(0, Math.min(30, Math.max(1, Number(body.limit) || 8)))
          .map(summary);
        return json({ runs });
      }
      case "detail": {
        if (!configured) return json({ error: "not configured" }, 503);
        const id = Number(body.id);
        if (!Number.isSafeInteger(id) || id <= 0) return json({ error: "bad request" }, 400);
        const token = await freshToken(sb, member);
        if (!token) return json({ error: "Strava isn't connected." }, 409);
        const res = await fetch(`${STRAVA}/api/v3/activities/${id}?include_all_efforts=false`, {
          headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000),
        });
        const bad = await stravaTrouble(sb, member, res);
        if (bad) return bad;
        const a = await res.json() as Act & Detail;
        // Only ever show you YOUR OWN activity, even if Strava would return someone else's.
        const { data: conn } = await sb.rpc("strava_get", { p_member: member });
        const mine = (conn as Conn[] | null)?.[0]?.athlete_id;
        if (!mine || a.athlete?.id !== mine) return json({ error: "That isn't one of your activities." }, 403);
        const EFFORTS = new Set(["400m", "1/2 mile", "1k", "1 mile", "2 mile", "5k", "10k", "15k", "10 mile", "20k", "half-marathon", "marathon"]);
        return json({
          run: summary(a),
          description: String(a.description ?? "").slice(0, 500),
          calories: Math.round(a.calories ?? 0) || null,
          device: a.device_name ? String(a.device_name).slice(0, 60) : null,
          gear: a.gear?.name ? String(a.gear.name).slice(0, 60) : null,
          splits: (a.splits_standard ?? []).slice(0, 60).map((s) => ({
            n: s.split, miles: Math.round((s.distance / MI) * 100) / 100, seconds: s.moving_time,
            elev_ft: Math.round((s.elevation_difference ?? 0) * FT), hr: s.average_heartrate ? Math.round(s.average_heartrate) : null,
          })),
          efforts: (a.best_efforts ?? []).filter((e) => EFFORTS.has(String(e.name).toLowerCase())).map((e) => ({ name: e.name, seconds: e.moving_time, pr: e.pr_rank === 1 })),
        });
      }
      case "disconnect": {
        const token = await freshToken(sb, member).catch(() => null);
        if (token) {
          await fetch(`${STRAVA}/oauth/deauthorize`, {
            method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ access_token: token }), signal: AbortSignal.timeout(10_000),
          }).catch(() => undefined);
        }
        await sb.rpc("strava_forget", { p_member: member });
        return json({ ok: true });
      }
      default:
        return json({ error: "unknown action" }, 400);
    }
  } catch (_e) {
    return json({ error: "Something went wrong talking to Strava. Retry." }, 502);
  }
});
