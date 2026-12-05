"use client";
// Feature requests / bug reports. Kept in its own small module so the club
// data layer stays untouched. Members see their own requests; the admin sees
// all of them (enforced by the database, not by this code).
import { supabaseBrowser } from "./supabase/client";
import { BackendError } from "./backend/types";

export type FeedbackKind = "idea" | "bug" | "other";
export type FeedbackStatus = "new" | "planned" | "done" | "declined";
export type Feedback = {
  id: string;
  member_id: string;
  kind: FeedbackKind;
  body: string;
  status: FeedbackStatus;
  admin_note: string | null;
  created_at: string;
};

export interface FeedbackApi {
  list(): Promise<Feedback[]>;
  send(kind: FeedbackKind, body: string): Promise<void>;
  setStatus(id: string, status: FeedbackStatus, note: string | null): Promise<void>;
  remove(id: string): Promise<void>;
}

const sortNewest = (a: Feedback, b: Feedback) => b.created_at.localeCompare(a.created_at);

function liveApi(): FeedbackApi {
  const sb = () => supabaseBrowser();
  const oops = (fallback: string) => new BackendError(fallback, true);
  return {
    async list() {
      const { data, error } = await sb().from("feedback").select("id, member_id, kind, body, status, admin_note, created_at").order("created_at", { ascending: false });
      if (error) throw oops("Couldn't load requests. Retry.");
      return (data ?? []) as Feedback[];
    },
    async send(kind, body) {
      const { error } = await sb().from("feedback").insert({ kind, body });
      if (error) throw oops("Couldn't send. Your message is still here — retry.");
    },
    async setStatus(id, status, note) {
      const { error } = await sb().from("feedback").update({ status, admin_note: note }).eq("id", id);
      if (error) throw oops("Couldn't update. Retry.");
    },
    async remove(id) {
      const { error } = await sb().from("feedback").delete().eq("id", id);
      if (error) throw oops("Couldn't remove. Retry.");
    },
  };
}

function demoApi(meId: string): FeedbackApi {
  const store: Feedback[] = [
    { id: "demo-fb-1", member_id: "demo-chaz", kind: "idea", body: "Shoe mileage tracker so we know when to replace them", status: "planned", admin_note: "Love it", created_at: "2026-12-02T15:00:00.000Z" },
  ];
  const failHook = () => {
    const w = typeof window !== "undefined" ? (window as unknown as { __demoFailNextSave?: boolean }) : null;
    if (w?.__demoFailNextSave) { w.__demoFailNextSave = false; throw new BackendError("Server error. Nothing was sent — retry.", true); }
  };
  const wait = () => new Promise((r) => setTimeout(r, 120));
  let seq = 0;
  return {
    async list() { await wait(); return store.map((f) => ({ ...f })).sort(sortNewest); }, // demo plays the admin
    async send(kind, body) {
      await wait(); failHook();
      if (!body.trim()) throw new BackendError("Write something first.", false);
      store.push({ id: `demo-fb-n${++seq}`, member_id: meId, kind, body: body.trim(), status: "new", admin_note: null, created_at: new Date().toISOString() });
    },
    async setStatus(id, status, note) { await wait(); failHook(); const f = store.find((x) => x.id === id); if (f) Object.assign(f, { status, admin_note: note }); },
    async remove(id) { await wait(); const i = store.findIndex((x) => x.id === id); if (i >= 0) store.splice(i, 1); },
  };
}

const demoCache = new Map<string, FeedbackApi>();
export function feedbackApi(mode: "live" | "demo", meId: string): FeedbackApi {
  if (mode === "live") return liveApi();
  if (!demoCache.has(meId)) demoCache.set(meId, demoApi(meId));
  return demoCache.get(meId)!;
}

export const KIND_LABEL: Record<FeedbackKind, string> = { idea: "Idea", bug: "Something's broken", other: "Other" };
export const STATUS_LABEL: Record<FeedbackStatus, string> = { new: "Sent", planned: "Planned", done: "Done", declined: "Not now" };
