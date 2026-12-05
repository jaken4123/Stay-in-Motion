"use client";
// Photo reactions. Own small module (like feedback) so the club data layer stays untouched.
import { supabaseBrowser } from "./supabase/client";
import { BackendError } from "./backend/types";

export type ReactionKind = "fire" | "flex" | "clap" | "laugh";
export const REACTIONS: { kind: ReactionKind; emoji: string; label: string }[] = [
  { kind: "fire", emoji: "🔥", label: "Fire" },
  { kind: "flex", emoji: "💪", label: "Strong" },
  { kind: "clap", emoji: "👏", label: "Applause" },
  { kind: "laugh", emoji: "😂", label: "Funny" },
];
export type Reaction = { run_id: string; member_id: string; kind: ReactionKind };

export interface ReactionsApi {
  list(runId: string): Promise<Reaction[]>;
  set(runId: string, kind: ReactionKind, on: boolean): Promise<void>;
}

function liveApi(): ReactionsApi {
  const sb = () => supabaseBrowser();
  return {
    async list(runId) {
      const { data, error } = await sb().from("photo_reactions").select("run_id, member_id, kind").eq("run_id", runId);
      if (error) throw new BackendError("Couldn't load reactions.", true);
      return (data ?? []) as Reaction[];
    },
    async set(runId, kind, on) {
      const { error } = on
        ? await sb().from("photo_reactions").upsert({ run_id: runId, kind }, { onConflict: "run_id,member_id,kind", ignoreDuplicates: true })
        : await sb().from("photo_reactions").delete().eq("run_id", runId).eq("kind", kind); // the database only lets you delete your own
      if (error) throw new BackendError("Couldn't save that reaction. Retry.", true);
    },
  };
}

function demoApi(meId: string): ReactionsApi {
  let store: Reaction[] = [];
  const wait = () => new Promise((r) => setTimeout(r, 80));
  return {
    async list(runId) { await wait(); return store.filter((r) => r.run_id === runId).map((r) => ({ ...r })); },
    async set(runId, kind, on) {
      await wait();
      const w = typeof window !== "undefined" ? (window as unknown as { __demoFailNextSave?: boolean }) : null;
      if (w?.__demoFailNextSave) { w.__demoFailNextSave = false; throw new BackendError("Server error. Retry.", true); }
      store = store.filter((r) => !(r.run_id === runId && r.kind === kind && r.member_id === meId));
      if (on) store.push({ run_id: runId, member_id: meId, kind });
    },
  };
}

const demoCache = new Map<string, ReactionsApi>();
export function reactionsApi(mode: "live" | "demo", meId: string): ReactionsApi {
  if (mode === "live") return liveApi();
  if (!demoCache.has(meId)) demoCache.set(meId, demoApi(meId));
  return demoCache.get(meId)!;
}
