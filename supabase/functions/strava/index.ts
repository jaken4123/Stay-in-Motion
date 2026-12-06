// Strava for Stay in Motion.
// - A member's Strava data is only ever returned to that member.
// - Club runs come from Strava only when the member taps "Log it", or after the
//   member turns on "Auto-log my Strava runs" themselves (then new runs arrive
//   by Strava webhook). Only runs count; other activities are view-only.
//
// POST actions (JSON {action, ...}):
//   status | start | exchange | recent | detail (+ charts & HR zones) | totals | set_auto | disconnect
// GET  ?hub.mode=subscribe...  Strava webhook validation
// POST {object_type, aspect_type, ...}  Strava webhook event
//
// Secrets: STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET (Supabase function secrets).
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

const APP = "https://stay-in-motion.vercel.app";
const REDIRECT = `${APP}/strava`;
const STRAVA = "https://www.strava.com";
const CALLBACK = `${Deno.env.get("SUPABASE_URL")}/functions/v1/strava`;
const RUN_TYPES = new Set(["Run", "TrailRun", "VirtualRun"]);
const MI = 1609.344, FT = 3.28084;

const cors = {
  "Access-Control-Allow-Origin": APP,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

type Conn = { athlete_id: number; access_token: string; refresh_token: string; expires_at: string };
type Act = {
  id: number; name: string; sport_type?: string; type?: string; distance: number; moving_time: number; elapsed_time?: number;
  start_date: string; start_date_local: string; total_elevation_gain?: number; elev_high?: number; elev_low?: number;
  max_speed?: number; average_heartrate?: number; max_heartrate?: number; average_cadence?: number;
  average_watts?: number; weighted_average_watts?: number; kilojoules?: number; suffer_score?: number | null;
  average_temp?: number; kudos_count?: number; comment_count?: number; total_photo_count?: number; photo_count?: number;
  pr_count?: number; achievement_count?: number; workout_type?: number | null; commute?: boolean; trainer?: boolean;
  map?: { summary_polyline?: string | null }; athlete?: { id: number }; private?: boolean;
};
type Detail = {
  description?: string; calories?: number; device_name?: string; gear?: { name?: string };
  splits_standard?: { split: number; distance: number; moving_time: number; elevation_difference?: number; average_heartrate?: number }[];
  laps?: { distance: number; moving_time: number; total_elevation_gain?: number; average_heartrate?: number }[];
  best_efforts?: { name: string; moving_time: number; pr_rank?: number | null }[];
  segment_efforts?: { name: string; distance: number; moving_time: number; pr_rank?: number | null; kom_rank?: number | null; segment?: { name?: string } }[];
};

const isRun = (a: { sport_type?: string; type?: string }) => RUN_TYPES.has(a.sport_type ?? a.type ?? "");
const r1 = (n: number | undefined | null, f = 1) => (n == null ? null : Math.round(n * f));
const WORKOUT: Record<number, string> = { 1: "Race", 2: "Long run", 3: "Workout", 11: "Race", 12: "Workout" };

function summary(a: Act, imported = false) {
  return {
    id: a.id, name: String(a.name ?? "").slice(0, 120), type: a.sport_type ?? a.type ?? "Workout", isRun: isRun(a),
    date: a.start_date_local.slice(0, 10), start: a.start_date_local.slice(0, 16),
    miles: Math.round((a.distance / MI) * 100) / 100, seconds: Math.round(a.moving_time), elapsed: Math.round(a.elapsed_time ?? a.moving_time),
    elev_ft: Math.round((a.total_elevation_gain ?? 0) * FT), elev_high_ft: r1(a.elev_high, FT), elev_low_ft: r1(a.elev_low, FT),
    max_mph: a.max_speed ? Math.round(a.max_speed * 2.23694 * 10) / 10 : null,
    avg_hr: r1(a.average_heartrate), max_hr: r1(a.max_heartrate),
    cadence: a.average_cadence ? Math.round(a.average_cadence * (isRun(a) ? 2 : 1)) : null,
    watts: r1(a.weighted_average_watts ?? a.average_watts), kj: r1(a.kilojoules), effort: a.suffer_score ?? null,
    temp_f: a.average_temp == null ? null : Math.round((a.average_temp * 9) / 5 + 32),
    kudos: a.kudos_count ?? 0, comments: a.comment_count ?? 0, photos: a.total_photo_count ?? a.photo_count ?? 0,
    prs: a.pr_count ?? 0, achievements: a.achievement_count ?? 0,
    tag: a.workout_type != null ? WORKOUT[a.workout_type] ?? null : null, commute: !!a.commute, private: !!a.private,
    polyline: (a.map?.summary_polyline ?? "").slice(0, 6000), indoor: !!a.trainer || (a.sport_type ?? a.type) === "VirtualRun",
    imported,
  };
}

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

const appCreds = () => ({ client_id: Deno.env.get("STRAVA_CLIENT_ID")!, client_secret: Deno.env.get("STRAVA_CLIENT_SECRET")! });

async function tokenCall(params: Record<string, string>) {
  const res = await fetch(`${STRAVA}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...appCreds(), ...params }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  return await res.json() as { access_token: string; refresh_token: string; expires_at: number; athlete?: { id: number } };
}

async function conn(sb: SupabaseClient, member: string): Promise<Conn | null> {
  const { data } = await sb.rpc("strava_get", { p_member: member });
  return (data as Conn[] | null)?.[0] ?? null;
}

async function freshToken(sb: SupabaseClient, member: string): Promise<string | null> {
  const c = await conn(sb, member);
  if (!c) return null;
  if (new Date(c.expires_at).getTime() - Date.now() > 120_000) return c.access_token;
  const t = await tokenCall({ grant_type: "refresh_token", refresh_token: c.refresh_token });
  await sb.rpc("strava_save", {
    p_member: member, p_athlete: c.athlete_id, p_access: t.access_token, p_refresh: t.refresh_token,
    p_expires: new Date(t.expires_at * 1000).toISOString(), p_scope: null,
  });
  return t.access_token;
}

async function stravaTrouble(sb: SupabaseClient, member: string, res: Response): Promise<Response | null> {
  if (res.ok) return null;
  if (res.status === 401) { await sb.rpc("strava_forget", { p_member: member }); return json({ error: "Strava access was removed. Connect again." }, 409); }
  if (res.status === 404) return json({ error: "That activity isn't available." }, 404);
  if (res.status === 429) return json({ error: "Strava is busy right now. Try again in a few minutes." }, 503);
  return json({ error: "Couldn't reach Strava. Retry." }, 502);
}

const get = (token: string, path: string) =>
  fetch(`${STRAVA}/api/v3${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });

type Cfg = { verify_token: string; subscription_id: number | null };
async function config(sb: SupabaseClient): Promise<Cfg | null> {
  const { data } = await sb.rpc("strava_config_get");
  return (data as Cfg[] | null)?.[0] ?? null;
}

/** Make sure Strava sends us activity events (one subscription for the whole app). */
async function ensureWebhook(sb: SupabaseClient): Promise<boolean> {
  const cfg = await config(sb);
  if (!cfg) return false;
  if (cfg.subscription_id) return true;
  const list = await fetch(`${STRAVA}/api/v3/push_subscriptions?${new URLSearchParams(appCreds())}`, { signal: AbortSignal.timeout(10_000) });
  if (list.ok) {
    const subs = await list.json() as { id: number; callback_url: string }[];
    const ours = subs.find((s) => s.callback_url === CALLBACK);
    if (ours) { await sb.rpc("strava_config_set_sub", { p_id: ours.id }); return true; }
  }
  const res = await fetch(`${STRAVA}/api/v3/push_subscriptions`, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...appCreds(), callback_url: CALLBACK, verify_token: cfg.verify_token }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) return false;
  const made = await res.json() as { id?: number };
  if (made.id) await sb.rpc("strava_config_set_sub", { p_id: made.id });
  return !!made.id;
}

/** Fetch an activity's streams (already ownership-checked), downsampled to ~240 points for charts. */
async function streamsFor(token: string, id: number, run: boolean) {
  const keys = "time,distance,heartrate,altitude,velocity_smooth,cadence,watts,temp,grade_smooth,moving";
  const res = await get(token, `/activities/${id}/streams?keys=${keys}&key_by_type=true`);
  if (!res.ok) return null;
  type S = { data: (number | boolean | null)[] };
  const raw = await res.json() as Record<string, S | undefined>;
  const dist = raw.distance?.data as number[] | undefined;
  if (!dist || dist.length < 2) return null;
  const n = dist.length, target = 240, step = Math.max(1, Math.ceil(n / target));
  const idx: number[] = [];
  for (let i = 0; i < n; i += step) idx.push(i);
  if (idx[idx.length - 1] !== n - 1) idx.push(n - 1);
  const moving = raw.moving?.data as boolean[] | undefined;
  // average each bucket so spikes don't vanish or dominate
  const pick = (key: string, f: (x: number) => number | null) => {
    const d = raw[key]?.data as (number | null)[] | undefined;
    if (!d || !d.some((x) => typeof x === "number" && x !== 0)) return undefined;
    return idx.map((i, k) => {
      const end = k + 1 < idx.length ? idx[k + 1] : n;
      let sum = 0, c = 0;
      for (let j = i; j < end; j++) { const x = d[j]; if (typeof x === "number" && (!moving || moving[j] !== false)) { sum += x; c++; } }
      return c ? f(sum / c) : null;
    });
  };
  const rnd = (x: number, p = 0) => Math.round(x * 10 ** p) / 10 ** p;
  return {
    mi: idx.map((i) => rnd(dist[i] / MI, 3)),
    hr: pick("heartrate", (x) => rnd(x)),
    ft: pick("altitude", (x) => rnd(x * FT)),
    pace: run ? pick("velocity_smooth", (x) => (x > 0.5 ? rnd(MI / x) : null)) : undefined,
    mph: run ? undefined : pick("velocity_smooth", (x) => rnd(x * 2.23694, 1)),
    cad: pick("cadence", (x) => rnd(x * (run ? 2 : 1))),
    watts: pick("watts", (x) => rnd(x)),
    tempF: pick("temp", (x) => rnd((x * 9) / 5 + 32)),
    grade: pick("grade_smooth", (x) => rnd(x, 1)),
  };
}

async function hrZones(token: string, id: number) {
  const res = await get(token, `/activities/${id}/zones`);
  if (!res.ok) return null;
  const z = await res.json() as { type: string; distribution_buckets?: { min: number; max: number; time: number }[] }[];
  const hr = z.find((x) => x.type === "heartrate")?.distribution_buckets;
  if (!hr?.length || !hr.some((b) => b.time > 0)) return null;
  return hr.slice(0, 7).map((b, i) => ({ n: i + 1, min: b.min, max: b.max, seconds: Math.round(b.time) }));
}

type WebhookEvent = { object_type: string; object_id: number; aspect_type: string; owner_id: number; subscription_id: number; updates?: Record<string, string> };

async function handleEvent(sb: SupabaseClient, ev: WebhookEvent) {
  if (ev.object_type === "athlete") {
    if (ev.updates?.authorized === "false") await sb.rpc("strava_forget_athlete", { p_athlete: ev.owner_id });
    return;
  }
  if (ev.object_type !== "activity") return;
  if (ev.aspect_type === "delete") { await sb.rpc("strava_delete_import", { p_activity: ev.object_id }); return; }
  const { data } = await sb.rpc("strava_by_athlete", { p_athlete: ev.owner_id });
  const who = (data as { member_id: string; auto_log: boolean; auto_since: string | null }[] | null)?.[0];
  if (!who) return;
  const token = await freshToken(sb, who.member_id);
  if (!token) return;
  const res = await get(token, `/activities/${ev.object_id}`);
  if (!res.ok) return;
  const a = await res.json() as Act;
  if (a.athlete?.id !== ev.owner_id) return;
  const p = { p_activity: a.id, p_date: a.start_date_local.slice(0, 10), p_miles: a.distance / MI, p_seconds: a.moving_time, p_notes: String(a.name ?? "").slice(0, 500) };
  if (ev.aspect_type === "update") {
    if (!isRun(a)) { await sb.rpc("strava_delete_import", { p_activity: a.id }); return; }
    const { data: done } = await sb.rpc("strava_update_import", p);
    if (done) return; // already imported; now in step with Strava
  }
  // New run (or an edit that just turned an activity into a run): import only with auto-log on,
  // and only runs that started after auto-log was switched on (12h grace for uploads from a watch).
  if (!who.auto_log || !who.auto_since || !isRun(a)) return;
  if (new Date(a.start_date).getTime() < new Date(who.auto_since).getTime() - 12 * 3600_000) return;
  await sb.rpc("strava_import_run", { p_member: who.member_id, ...p });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const configured = !!(Deno.env.get("STRAVA_CLIENT_ID") && Deno.env.get("STRAVA_CLIENT_SECRET"));
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Strava checks our webhook URL when we subscribe.
  if (req.method === "GET") {
    const u = new URL(req.url);
    if (u.searchParams.get("hub.mode") !== "subscribe") return json({ error: "method" }, 405);
    const cfg = await config(sb);
    if (!cfg || u.searchParams.get("hub.verify_token") !== cfg.verify_token) return json({ error: "forbidden" }, 403);
    return new Response(JSON.stringify({ "hub.challenge": u.searchParams.get("hub.challenge") ?? "" }), { headers: { "content-type": "application/json" } });
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);

  let body: { action?: string; code?: string; state?: string; scope?: string; id?: unknown; limit?: unknown; on?: unknown } & Partial<WebhookEvent>;
  try { body = await req.json(); } catch { return json({ error: "bad request" }, 400); }

  // Webhook event from Strava: answer fast, do the work in the background.
  if (!body.action && body.object_type && body.subscription_id) {
    const cfg = await config(sb);
    if (!configured || !cfg?.subscription_id || Number(body.subscription_id) !== Number(cfg.subscription_id)) return json({ ok: true });
    const work = handleEvent(sb, body as WebhookEvent).catch(() => undefined);
    // deno-lint-ignore no-explicit-any
    const rt = (globalThis as any).EdgeRuntime;
    if (rt?.waitUntil) rt.waitUntil(work); else await work;
    return json({ ok: true });
  }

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
        const c = await conn(sb, member);
        const { data: a } = await sb.rpc("strava_auto_status", { p_member: member });
        const auto = (a as { auto_log: boolean; auto_since: string | null }[] | null)?.[0];
        return json({ configured, connected: !!c, auto: !!auto?.auto_log, autoSince: auto?.auto_since ?? null });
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
        const res = await get(token, `/athlete/activities?per_page=50`);
        const bad = await stravaTrouble(sb, member, res);
        if (bad) return bad;
        const acts = (await res.json() as Act[]).filter((a) => a.moving_time > 0);
        const { data: ids } = await sb.rpc("strava_imported_ids", { p_member: member });
        const imported = new Set(((ids as number[] | null) ?? []).map(Number));
        const limit = Math.min(50, Math.max(1, Number(body.limit) || 8));
        return json({ runs: acts.slice(0, limit).map((a) => summary(a, imported.has(a.id))) });
      }
      case "detail": {
        if (!configured) return json({ error: "not configured" }, 503);
        const id = Number(body.id);
        if (!Number.isSafeInteger(id) || id <= 0) return json({ error: "bad request" }, 400);
        const token = await freshToken(sb, member);
        if (!token) return json({ error: "Strava isn't connected." }, 409);
        const res = await get(token, `/activities/${id}?include_all_efforts=false`);
        const bad = await stravaTrouble(sb, member, res);
        if (bad) return bad;
        const a = await res.json() as Act & Detail;
        // Only ever show you YOUR OWN activity, even if Strava would return someone else's.
        const mine = (await conn(sb, member))?.athlete_id;
        if (!mine || a.athlete?.id !== mine) return json({ error: "That isn't one of your activities." }, 403);
        const [{ data: ids }, streams, zones] = await Promise.all([
          sb.rpc("strava_imported_ids", { p_member: member }),
          streamsFor(token, a.id, isRun(a) || /Walk|Hike/.test(a.sport_type ?? a.type ?? "")).catch(() => null),
          hrZones(token, a.id).catch(() => null),
        ]);
        const EFFORTS = new Set(["400m", "1/2 mile", "1k", "1 mile", "2 mile", "5k", "10k", "15k", "10 mile", "20k", "half-marathon", "marathon"]);
        return json({
          run: summary(a, ((ids as number[] | null) ?? []).map(Number).includes(a.id)),
          description: String(a.description ?? "").slice(0, 500),
          calories: Math.round(a.calories ?? 0) || null,
          device: a.device_name ? String(a.device_name).slice(0, 60) : null,
          gear: a.gear?.name ? String(a.gear.name).slice(0, 60) : null,
          splits: (a.splits_standard ?? []).slice(0, 60).map((s) => ({
            n: s.split, miles: Math.round((s.distance / MI) * 100) / 100, seconds: s.moving_time,
            elev_ft: Math.round((s.elevation_difference ?? 0) * FT), hr: r1(s.average_heartrate),
          })),
          laps: (a.laps ?? []).length > 1 ? (a.laps ?? []).slice(0, 40).map((l, i) => ({
            n: i + 1, miles: Math.round((l.distance / MI) * 100) / 100, seconds: l.moving_time,
            elev_ft: Math.round((l.total_elevation_gain ?? 0) * FT), hr: r1(l.average_heartrate),
          })) : [],
          efforts: (a.best_efforts ?? []).filter((e) => EFFORTS.has(String(e.name).toLowerCase())).map((e) => ({ name: e.name, seconds: e.moving_time, pr: e.pr_rank === 1 })),
          streams, zones,
          segments: (a.segment_efforts ?? []).slice(0, 15).map((s) => ({
            name: String(s.segment?.name ?? s.name ?? "").slice(0, 80), miles: Math.round((s.distance / MI) * 100) / 100,
            seconds: s.moving_time, pr: s.pr_rank ?? null, kom: s.kom_rank ?? null,
          })),
        });
      }
      case "totals": {
        if (!configured) return json({ error: "not configured" }, 503);
        const token = await freshToken(sb, member);
        const c = await conn(sb, member);
        if (!token || !c) return json({ error: "Strava isn't connected." }, 409);
        const res = await get(token, `/athletes/${c.athlete_id}/stats`);
        const bad = await stravaTrouble(sb, member, res);
        if (bad) return bad;
        type T = { count: number; distance: number; moving_time: number; elevation_gain: number };
        const s = await res.json() as Record<string, T | number | undefined>;
        const t = (k: string) => {
          const v = s[k] as T | undefined;
          return v ? { count: v.count, miles: Math.round(v.distance / MI), hours: Math.round(v.moving_time / 360) / 10, elev_ft: Math.round(v.elevation_gain * FT) } : null;
        };
        return json({
          run: { recent: t("recent_run_totals"), ytd: t("ytd_run_totals"), all: t("all_run_totals") },
          ride: { recent: t("recent_ride_totals"), ytd: t("ytd_ride_totals"), all: t("all_ride_totals") },
          swim: { recent: t("recent_swim_totals"), ytd: t("ytd_swim_totals"), all: t("all_swim_totals") },
        });
      }
      case "set_auto": {
        if (!configured) return json({ error: "not configured" }, 503);
        if (!(await conn(sb, member))) return json({ error: "Connect Strava first." }, 409);
        const on = body.on === true;
        if (on && !(await ensureWebhook(sb))) return json({ error: "Strava didn't accept the auto-log setup. Try again in a minute." }, 502);
        await sb.rpc("strava_set_auto", { p_member: member, p_on: on });
        return json({ ok: true, auto: on });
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
