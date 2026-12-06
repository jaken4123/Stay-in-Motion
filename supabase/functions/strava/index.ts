// Strava import: lets a member pull their OWN recent runs to pre-fill Log Run.
// Strava data is never stored and only ever returned to the member it belongs to.
//
// Actions (POST JSON {action, ...}):
//   status      (signed in)  -> { configured, connected }
//   start       (signed in)  -> { url }  Strava consent page, with a one-time state
//   exchange    (state)      -> { ok }   finishes the connection (no app session
//                                        needed: the one-time state identifies the member)
//   recent      (signed in)  -> { runs: [{ id, name, date, miles, seconds }] }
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const configured = !!(Deno.env.get("STRAVA_CLIENT_ID") && Deno.env.get("STRAVA_CLIENT_SECRET"));
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let body: { action?: string; code?: string; state?: string; scope?: string };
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
        const res = await fetch(`${STRAVA}/api/v3/athlete/activities?per_page=15`, {
          headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000),
        });
        if (res.status === 401) { await sb.rpc("strava_forget", { p_member: member }); return json({ error: "Strava access was removed. Connect again." }, 409); }
        if (res.status === 429) return json({ error: "Strava is busy right now. Try again in a few minutes." }, 503);
        if (!res.ok) return json({ error: "Couldn't reach Strava. Retry." }, 502);
        const acts = await res.json() as { id: number; name: string; sport_type?: string; type?: string; distance: number; moving_time: number; start_date_local: string }[];
        const runs = acts
          .filter((a) => RUN_TYPES.has(a.sport_type ?? a.type ?? "") && a.distance > 0 && a.moving_time > 0)
          .slice(0, 8)
          .map((a) => ({
            id: a.id, name: String(a.name ?? "").slice(0, 120), date: a.start_date_local.slice(0, 10),
            miles: Math.round((a.distance / 1609.344) * 100) / 100, seconds: Math.round(a.moving_time),
          }));
        return json({ runs });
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
