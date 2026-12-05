"use client";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { supabaseBrowser } from "../supabase/client";
import { todayInClub } from "../dates";
import type { Badge, ClubData, ClubSettings, GratitudeEntry, GratitudeShare, Member, MemberPrefs, PersonalGoal, PoopEntry, PrivateData, PushSub, Run, RunPhoto, TeamGoal, VentNote } from "../types";
import { BackendError, type ClubBackend, type GratitudeInput, type PoopInput, type PrefsPatch, type RunInput } from "./types";

const PHOTO_BUCKET = "run-photos";
const num = (v: unknown) => (typeof v === "string" ? Number(v) : (v as number));

function fail(e: PostgrestError | null, fallback: string): never {
  const msg = e?.message ?? fallback;
  // 23514 check violation / 22023 bad value / 42501 permission: not worth retrying as-is
  const retryable = !e?.code || !["23514", "22023", "42501", "23505", "22P02"].includes(e.code);
  throw new BackendError(friendly(e) ?? msg, retryable);
}

function friendly(e: PostgrestError | null): string | null {
  if (!e) return null;
  if (e.code === "42501") return "You don't have permission to do that.";
  if (e.message.includes("future")) return "That date is in the future.";
  if (e.message.includes("runs_plausible_pace")) return "That pace looks off — check miles and time.";
  if (e.code === "23514") return "Some values are out of range.";
  return null;
}

const toRun = (r: Record<string, unknown>): Run => ({
  ...(r as unknown as Run),
  distance_mi: num(r.distance_mi),
  duration_s: num(r.duration_s),
});

async function fetchAll<T>(sb: SupabaseClient, table: string, order: string): Promise<T[]> {
  const page = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await sb.from(table).select("*").order(order).range(from, from + page - 1);
    if (error) fail(error, `Could not load ${table}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < page) return out;
  }
}

export class SupabaseBackend implements ClubBackend {
  readonly mode = "live" as const;
  private sb = supabaseBrowser();

  today() {
    return todayInClub();
  }

  now() {
    return new Date();
  }

  async load(): Promise<ClubData> {
    const sb = this.sb;
    const [me, settings, members, runs, goals, teamGoals, badges, prefs] = await Promise.all([
      sb.rpc("current_member_id"),
      sb.from("club_settings").select("*").single(),
      sb.from("members").select("*").order("rotation_slot"),
      fetchAll<Record<string, unknown>>(sb, "runs", "run_date"),
      fetchAll<Record<string, unknown>>(sb, "personal_goals", "set_at"),
      sb.from("team_goals").select("*"),
      fetchAll<Badge>(sb, "badges", "created_at"),
      sb.from("member_prefs").select("*").maybeSingle(),
    ]);
    if (me.error) fail(me.error, "Could not verify membership");
    if (!me.data) throw new BackendError("not-a-member", false);
    if (settings.error) fail(settings.error, "Could not load club settings");
    if (members.error) fail(members.error, "Could not load members");
    if (teamGoals.error) fail(teamGoals.error, "Could not load team goals");
    const s = settings.data as Record<string, unknown>;
    return {
      meId: me.data as string,
      settings: {
        club_name: s.club_name as string,
        season_start: s.season_start as string,
        default_team_goal_mi: num(s.default_team_goal_mi),
        strava_club_url: (s.strava_club_url as string | null) ?? null,
      },
      members: (members.data ?? []) as Member[],
      runs: runs.map(toRun),
      goals: goals.map((g) => ({ ...(g as unknown as PersonalGoal), weekly_goal_mi: num(g.weekly_goal_mi) })),
      teamGoals: ((teamGoals.data ?? []) as Record<string, unknown>[]).map(
        (t) => ({ week_start: t.week_start as string, goal_mi: num(t.goal_mi) }) as TeamGoal,
      ),
      badges,
      prefs: (prefs.data as MemberPrefs | null) ?? null,
    };
  }

  async logRun(input: RunInput): Promise<Run> {
    const { data, error } = await this.sb.from("runs").insert(input).select("*").single();
    if (!error) return toRun(data);
    if (error.code === "23505") {
      // Same client_id already saved (double tap or retry after a dropped response).
      const again = await this.sb.from("runs").select("*").eq("client_id", input.client_id).single();
      if (!again.error) return toRun(again.data);
    }
    fail(error, "Could not save run");
  }

  async updateRun(id: string, patch: Omit<RunInput, "client_id">): Promise<Run> {
    const { data, error } = await this.sb.from("runs").update(patch).eq("id", id).select("*").single();
    if (error) fail(error, "Could not update run");
    return toRun(data);
  }

  async deleteRun(id: string) {
    const photo = await this.sb.from("run_photos").select("path").eq("run_id", id).maybeSingle();
    const { error, count } = await this.sb.from("runs").delete({ count: "exact" }).eq("id", id);
    if (error) fail(error, "Could not delete run");
    if (count === 0) throw new BackendError("Run not found or not yours.", false);
    // The photo row went with the run; remove its file too (best effort).
    if (photo.data?.path) await this.sb.storage.from(PHOTO_BUCKET).remove([photo.data.path]).catch(() => {});
  }

  async sendBadge(input: { run_id: string; kind: string; wording: string; recipient_id: string }) {
    const { error } = await this.sb
      .from("badges")
      .upsert(input, { onConflict: "run_id,kind", ignoreDuplicates: true });
    if (error) fail(error, "Could not send badge");
  }

  async setPersonalGoal(miles: number) {
    const { error } = await this.sb.from("personal_goals").insert({ weekly_goal_mi: miles });
    if (error) fail(error, "Could not save goal");
  }

  async setTeamGoal(week_start: string, goal_mi: number) {
    const { error } = await this.sb.from("team_goals").upsert({ week_start, goal_mi }, { onConflict: "week_start" });
    if (error) fail(error, "Could not save team goal");
  }

  async updateSettings(patch: Partial<Pick<ClubSettings, "season_start" | "default_team_goal_mi" | "strava_club_url">>) {
    const { error } = await this.sb.from("club_settings").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", true);
    if (error) fail(error, "Could not save settings");
  }

  async updateMember(id: string, patch: Partial<Pick<Member, "active" | "display_name" | "short_name">>) {
    const { error } = await this.sb.from("members").update(patch).eq("id", id);
    if (error) fail(error, "Could not update member");
  }

  async memberStatus() {
    const { data, error } = await this.sb.rpc("admin_member_status");
    if (error) fail(error, "Could not load member status");
    return data ?? [];
  }

  async setMemberEmail(memberId: string, email: string) {
    const { error } = await this.sb.rpc("admin_set_member_email", { p_member_id: memberId, p_email: email });
    if (error) fail(error, "Could not save email");
  }

  async setPrefs(patch: PrefsPatch) {
    const { data: me } = await this.sb.rpc("current_member_id");
    if (!me) return;
    const { error } = await this.sb
      .from("member_prefs")
      .upsert({ member_id: me, ...patch, updated_at: new Date().toISOString() }, { onConflict: "member_id" });
    if (error) fail(error, "Could not save preferences");
  }

  async loadPrivate(): Promise<PrivateData> {
    const sb = this.sb;
    const [gratitude, shares, poops, vents] = await Promise.all([
      fetchAll<GratitudeEntry>(sb, "gratitude_entries", "entry_date"),
      fetchAll<GratitudeShare>(sb, "gratitude_shares", "shared_at"),
      fetchAll<Record<string, unknown>>(sb, "poop_logs", "logged_at"),
      fetchAll<VentNote>(sb, "vent_notes", "created_at"),
    ]);
    return {
      gratitude,
      shares,
      poops: poops.map((p) => ({ ...(p as unknown as PoopEntry), est_weight: p.est_weight == null ? null : num(p.est_weight) })),
      vents,
    };
  }

  async saveGratitude(input: GratitudeInput, id?: string) {
    const q = id
      ? this.sb.from("gratitude_entries").update(input).eq("id", id)
      : this.sb.from("gratitude_entries").insert(input);
    const { data, error } = await q.select("*").single();
    if (error) fail(error, "Could not save");
    return data as GratitudeEntry;
  }

  async deleteGratitude(id: string) {
    const { error } = await this.sb.from("gratitude_entries").delete().eq("id", id);
    if (error) fail(error, "Could not delete");
  }

  async shareGratitude(id: string, share1: boolean, share2: boolean) {
    const { error } = await this.sb.rpc("gratitude_share", { p_entry_id: id, p_share1: share1, p_share2: share2 });
    if (error) fail(error, "Could not share");
  }

  async unshareGratitude(id: string) {
    const { error } = await this.sb.rpc("gratitude_unshare", { p_entry_id: id });
    if (error) fail(error, "Could not unshare");
  }

  async savePoop(input: PoopInput, id?: string) {
    const q = id ? this.sb.from("poop_logs").update(input).eq("id", id) : this.sb.from("poop_logs").insert(input);
    const { data, error } = await q.select("*").single();
    if (error) fail(error, "Could not save");
    const p = data as Record<string, unknown>;
    return { ...(p as unknown as PoopEntry), est_weight: p.est_weight == null ? null : num(p.est_weight) };
  }

  async deletePoop(id: string) {
    const { error } = await this.sb.from("poop_logs").delete().eq("id", id);
    if (error) fail(error, "Could not delete");
  }

  async saveVent(body: string) {
    const { data, error } = await this.sb.from("vent_notes").insert({ body }).select("*").single();
    if (error) fail(error, "Could not save");
    return data as VentNote;
  }

  async deleteVent(id: string) {
    const { error } = await this.sb.from("vent_notes").delete().eq("id", id);
    if (error) fail(error, "Could not delete");
  }

  // ---- Run Camera Roll ----
  async listPhotos(): Promise<RunPhoto[]> {
    const { data, error } = await this.sb.from("run_photos").select("run_id, member_id, path, width, height, updated_at, runs(run_date)");
    if (error) fail(error, "Could not load photos");
    const rows = (data ?? []) as unknown as (Omit<RunPhoto, "url" | "run_date"> & { runs: { run_date: string } | null })[];
    if (!rows.length) return [];
    const signed = await this.sb.storage.from(PHOTO_BUCKET).createSignedUrls(rows.map((r) => r.path), 3600);
    if (signed.error) throw new BackendError("Could not load photos. Retry.", true);
    const urls = new Map<string, string>(((signed.data ?? []) as { path: string | null; signedUrl: string }[]).map((x) => [x.path ?? "", x.signedUrl]));
    return rows
      .filter((r) => urls.get(r.path) && r.runs)
      .map((r) => ({ run_id: r.run_id, member_id: r.member_id, path: r.path, width: r.width, height: r.height, updated_at: r.updated_at, run_date: r.runs!.run_date, url: urls.get(r.path)! }))
      .sort((a, b) => (a.run_date === b.run_date ? b.updated_at.localeCompare(a.updated_at) : b.run_date.localeCompare(a.run_date)));
  }

  async saveRunPhoto(runId: string, jpeg: Blob, width: number, height: number) {
    const { data: me } = await this.sb.rpc("current_member_id");
    if (!me) throw new BackendError("You don't have permission to do that.", false);
    const rand = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
    const path = `${me}/${runId}-${rand}.jpg`;
    const bucket = this.sb.storage.from(PHOTO_BUCKET);
    const up = await bucket.upload(path, jpeg, { contentType: "image/jpeg", upsert: false, cacheControl: "3600" });
    if (up.error) throw new BackendError("Couldn't upload the photo. Check your connection and retry.", true);
    const existing = await this.sb.from("run_photos").select("path").eq("run_id", runId).maybeSingle();
    const { error } = existing.data
      ? await this.sb.from("run_photos").update({ path, width, height }).eq("run_id", runId)
      : await this.sb.from("run_photos").insert({ run_id: runId, path, width, height });
    if (error) {
      await bucket.remove([path]).catch(() => {});
      fail(error, "Could not save photo");
    }
    if (existing.data?.path) await bucket.remove([existing.data.path]).catch(() => {}); // replaced: drop the old file
  }

  async deleteRunPhoto(runId: string) {
    const { data, error } = await this.sb.from("run_photos").delete().eq("run_id", runId).select("path");
    if (error) fail(error, "Could not delete photo");
    if (!data?.length) throw new BackendError("Photo not found or not yours.", false);
    await this.sb.storage.from(PHOTO_BUCKET).remove(data.map((d) => d.path as string)).catch(() => {});
  }

  // ---- Morning Boost ----
  async pushPublicKey() {
    const { data, error } = await this.sb.rpc("push_public_key");
    if (error) fail(error, "Could not reach the server");
    return (data as string | null) ?? null;
  }

  async savePushSubscription(sub: PushSub) {
    const { error } = await this.sb.from("push_subscriptions").insert(sub);
    if (!error) return;
    if (error.code === "23505") {
      // Same device again (e.g. time zone changed): refresh keys + zone.
      const again = await this.sb.from("push_subscriptions")
        .update({ p256dh: sub.p256dh, auth: sub.auth, time_zone: sub.time_zone }).eq("endpoint", sub.endpoint);
      if (!again.error) return;
      fail(again.error, "Could not save notification settings");
    }
    fail(error, "Could not save notification settings");
  }

  async deletePushSubscription(endpoint: string) {
    const { error } = await this.sb.from("push_subscriptions").delete().eq("endpoint", endpoint);
    if (error) fail(error, "Could not update notification settings");
  }

  subscribe(onChange: () => void, onStatus: (live: boolean) => void) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const bump = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(onChange, 250);
    };
    const channel = this.sb.channel("club-changes");
    for (const table of ["runs", "badges", "personal_goals", "team_goals", "club_settings", "run_photos"]) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, bump);
    }
    channel.subscribe((status) => onStatus(status === "SUBSCRIBED"));
    return () => {
      if (timer) clearTimeout(timer);
      onStatus(false);
      void this.sb.removeChannel(channel);
    };
  }

  async signOut() {
    await this.sb.auth.signOut();
  }
}
