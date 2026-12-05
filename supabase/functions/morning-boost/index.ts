// Morning Boost sender. Called every 15 minutes by the database scheduler
// (pg_cron). Sends one gentle, generic notification to each opted-in device
// whose local time is in the 7 o'clock hour and that hasn't had one today.
//
// Security:
// - Only callers presenting the random token stored in public.push_config
//   (readable by the database scheduler, never by the app) are served.
// - The push signing key is created here on first run and stored server-side.
// - Nothing personal goes into the notification.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { boostMessage, buildPushRequest, generateVapidKeys, isKnownPushEndpoint, type VapidKeys } from "./webpush.ts";

const SUBJECT = "https://stay-in-motion.vercel.app";

function sameToken(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: cfg, error: cfgErr } = await sb.from("push_config").select("cron_token, vapid_public, vapid_private_jwk").single();
  if (cfgErr || !cfg) return new Response("not configured", { status: 500 });
  const token = req.headers.get("x-boost-token") ?? "";
  if (!sameToken(token, cfg.cron_token)) return new Response("unauthorized", { status: 401 });

  // First run: create the signing key pair (only if no other run beat us to it).
  let keys: VapidKeys;
  if (cfg.vapid_public && cfg.vapid_private_jwk) {
    keys = { publicKey: cfg.vapid_public, privateJwk: cfg.vapid_private_jwk };
  } else {
    const fresh = await generateVapidKeys();
    await sb.from("push_config").update({ vapid_public: fresh.publicKey, vapid_private_jwk: fresh.privateJwk }).is("vapid_public", null);
    const { data: again } = await sb.from("push_config").select("vapid_public, vapid_private_jwk").single();
    keys = { publicKey: again!.vapid_public, privateJwk: again!.vapid_private_jwk };
  }

  const url = new URL(req.url);
  if (url.searchParams.get("setup") === "1") return Response.json({ ready: true });

  // Claim due devices (marks them sent for today first, so no double sends).
  const { data: due, error } = await sb.rpc("boost_claim_due");
  if (error) return new Response("claim failed", { status: 500 });

  const msg = boostMessage(new Date());
  let sent = 0, gone = 0, failed = 0;
  for (const sub of (due ?? []) as { id: string; endpoint: string; p256dh: string; auth: string }[]) {
    if (!isKnownPushEndpoint(sub.endpoint)) { failed++; continue; }
    try {
      const { url: to, init } = await buildPushRequest(sub, msg, keys, SUBJECT);
      const res = await fetch(to, { ...init, signal: AbortSignal.timeout(10_000) });
      if (res.ok) sent++;
      else if (res.status === 404 || res.status === 410) {
        // The phone dropped this subscription (app removed or permission revoked).
        await sb.from("push_subscriptions").delete().eq("id", sub.id);
        gone++;
      } else failed++;
    } catch {
      failed++;
    }
  }
  // Counts only: no endpoints, names or anything identifying in the response.
  return Response.json({ sent, gone, failed });
});
