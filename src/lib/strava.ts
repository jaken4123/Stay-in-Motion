"use client";
// Strava import (personal pre-fill). Talks only to our own server function;
// tokens never reach the browser. Demo mode has no Strava.
import { supabaseBrowser } from "./supabase/client";
import { BackendError } from "./backend/types";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./env";

export type StravaRun = { id: number; name: string; date: string; miles: number; seconds: number };
export type StravaStatus = { configured: boolean; connected: boolean };

export interface StravaApi {
  status(): Promise<StravaStatus>;
  connect(): Promise<void>;       // sends the browser to Strava's consent page
  recent(): Promise<StravaRun[]>;
  disconnect(): Promise<void>;
}

async function call<T>(action: string, extra: Record<string, unknown> = {}, signedIn = true): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json", apikey: SUPABASE_ANON_KEY };
  if (signedIn) {
    const { data } = await supabaseBrowser().auth.getSession();
    if (!data.session) throw new BackendError("Sign in first.", false);
    headers.authorization = `Bearer ${data.session.access_token}`;
  }
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/strava`, { method: "POST", headers, body: JSON.stringify({ action, ...extra }) });
  } catch {
    throw new BackendError("Couldn't reach the server. Check your connection.", true);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new BackendError(typeof body.error === "string" && body.error.length < 200 ? body.error : "Strava didn't respond. Retry.", true);
  return body as T;
}

/** Finish the connection on the /strava return page (no app session needed). */
export function finishStravaConnect(code: string, state: string, scope: string) {
  return call<{ ok: true }>("exchange", { code, state, scope }, false);
}

export function stravaApi(mode: "live" | "demo"): StravaApi {
  if (mode !== "live") {
    return {
      status: async () => ({ configured: false, connected: false }),
      connect: async () => undefined,
      recent: async () => [],
      disconnect: async () => undefined,
    };
  }
  return {
    status: () => call<StravaStatus>("status"),
    async connect() {
      const { url } = await call<{ url: string }>("start");
      if (!url.startsWith("https://www.strava.com/")) throw new BackendError("Unexpected Strava link.", false);
      window.location.href = url;
    },
    recent: async () => (await call<{ runs: StravaRun[] }>("recent")).runs,
    disconnect: async () => { await call("disconnect"); },
  };
}

/** A Strava run that already looks logged (same day, within 0.05 mi). */
export function looksLogged(r: StravaRun, mine: { run_date: string; distance_mi: number }[]) {
  return mine.some((m) => m.run_date === r.date && Math.abs(m.distance_mi - r.miles) <= 0.05);
}
