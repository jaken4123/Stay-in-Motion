"use client";
// Strava import (personal pre-fill). Talks only to our own server function;
// tokens never reach the browser. Demo mode has no Strava.
import { supabaseBrowser } from "./supabase/client";
import { BackendError } from "./backend/types";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./env";
import type { Streams, Zone } from "./streams";

export type StravaRun = {
  id: number; name: string; date: string; miles: number; seconds: number;
  // extra detail (present from the server; optional so older shapes still work)
  start?: string; elapsed?: number; elev_ft?: number; avg_hr?: number | null; max_hr?: number | null; cadence?: number | null;
  kudos?: number; prs?: number; achievements?: number; polyline?: string; indoor?: boolean;
  type?: string; isRun?: boolean; imported?: boolean; elev_high_ft?: number | null; elev_low_ft?: number | null;
  max_mph?: number | null; watts?: number | null; kj?: number | null; effort?: number | null; temp_f?: number | null;
  comments?: number; photos?: number; tag?: string | null; commute?: boolean; private?: boolean;
};
export type StravaTotals = { count: number; miles: number; hours: number; elev_ft: number } | null;
export type StravaStats = {
  run: { recent: StravaTotals; ytd: StravaTotals; all: StravaTotals };
  ride: { recent: StravaTotals; ytd: StravaTotals; all: StravaTotals };
  swim: { recent: StravaTotals; ytd: StravaTotals; all: StravaTotals };
};
export type StravaDetail = {
  run: StravaRun; description: string; calories: number | null; device: string | null; gear: string | null;
  splits: { n: number; miles: number; seconds: number; elev_ft: number; hr: number | null }[];
  efforts: { name: string; seconds: number; pr: boolean }[];
  laps?: { n: number; miles: number; seconds: number; elev_ft: number; hr: number | null }[];
  segments?: { name: string; miles: number; seconds: number; pr: number | null; kom: number | null }[];
  streams?: Streams | null;
  zones?: Zone[] | null;
};
export type StravaStatus = { configured: boolean; connected: boolean; auto?: boolean; autoSince?: string | null };

export interface StravaApi {
  status(): Promise<StravaStatus>;
  connect(): Promise<void>;       // sends the browser to Strava's consent page
  recent(limit?: number): Promise<StravaRun[]>;
  detail(id: number): Promise<StravaDetail>;
  totals(): Promise<StravaStats>;
  setAuto(on: boolean): Promise<void>;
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
      detail: async () => { throw new BackendError("Strava isn't available in demo mode.", false); },
      totals: async () => { throw new BackendError("Strava isn't available in demo mode.", false); },
      setAuto: async () => undefined,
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
    recent: async (limit = 8) => (await call<{ runs: StravaRun[] }>("recent", { limit })).runs,
    detail: (id) => call<StravaDetail>("detail", { id }),
    totals: () => call<StravaStats>("totals"),
    setAuto: async (on) => { await call("set_auto", { on }); },
    disconnect: async () => { await call("disconnect"); },
  };
}

export { decodePolyline, looksLogged, routePath } from "./route";
