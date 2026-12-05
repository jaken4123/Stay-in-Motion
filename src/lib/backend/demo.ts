// Local demo / preview backend. Placeholder runners only — no real accounts,
// no network. Used by `npm run dev:demo` and /preview, never in production.

import { type ISODate, addDays, weekStart, zonedMidnight } from "../dates";
import type { Badge, ClubData, GratitudeEntry, Member, PersonalGoal, PoopEntry, PrivateData, PushSub, Run, RunPhoto, VentNote } from "../types";
import { BackendError, type BadgeInput, type ClubBackend, type GratitudeInput, type MemberAdminStatus, type PoopInput, type PrefsPatch, type RunInput } from "./types";

export type DemoScenario = "empty" | "midweek" | "goal" | "complete";

export const SCENARIOS: { id: DemoScenario; label: string; today: ISODate }[] = [
  { id: "empty", label: "First-time empty", today: "2026-12-03" },
  { id: "midweek", label: "Midweek close battle", today: "2026-12-03" },
  { id: "goal", label: "Goal reached", today: "2026-12-05" },
  { id: "complete", label: "Completed week", today: "2026-12-07" },
];

const MEMBERS: Member[] = [
  { id: "demo-jake", slug: "jake", display_name: "Jake Nelson", short_name: "Jake", initials: "JN", color: "#A855F7", rotation_slot: 0, is_admin: true, active: true },
  { id: "demo-chaz", slug: "chaz", display_name: "Chaz Nelson", short_name: "Chaz", initials: "CN", color: "#3B82F6", rotation_slot: 1, is_admin: false, active: true },
  { id: "demo-stephen", slug: "stephen", display_name: "Stephen Edwards", short_name: "Stephen", initials: "SE", color: "#EF4444", rotation_slot: 2, is_admin: false, active: true },
  { id: "demo-jordan", slug: "jordan", display_name: "Jordan Springwater", short_name: "Jordan", initials: "JS", color: "#F97316", rotation_slot: 3, is_admin: false, active: true },
];

const PACE: Record<string, number> = { jake: 540, chaz: 600, stephen: 510, jordan: 570 }; // s per mile

// [date, miles] per runner. Week 3 (Nov 30–Dec 6) is the featured week.
const HISTORY: Record<string, [ISODate, number][]> = {
  jake: [["2026-11-16", 4], ["2026-11-17", 3], ["2026-11-19", 5], ["2026-11-21", 4],
    ["2026-11-23", 4], ["2026-11-25", 3.5], ["2026-11-28", 6],
    ["2026-11-30", 4], ["2026-12-01", 3.2], ["2026-12-03", 4.5]],
  chaz: [["2026-11-17", 3], ["2026-11-20", 3], ["2026-11-22", 5],
    ["2026-11-24", 3], ["2026-11-29", 4],
    ["2026-12-01", 2.5]],
  stephen: [["2026-11-16", 6], ["2026-11-18", 5], ["2026-11-21", 7],
    ["2026-11-23", 6], ["2026-11-26", 3.8], ["2026-11-28", 5.2],
    ["2026-12-02", 4]],
  jordan: [["2026-11-16", 5], ["2026-11-18", 4], ["2026-11-20", 6], ["2026-11-22", 7],
    ["2026-11-24", 5], ["2026-11-26", 3], ["2026-11-29", 8],
    ["2026-11-30", 5.1], ["2026-12-02", 4.6], ["2026-12-03", 4.5]],
};
const LATE_WEEK: Record<string, [ISODate, number][]> = {
  jake: [["2026-12-04", 3.5], ["2026-12-05", 2]],
  chaz: [["2026-12-04", 3]],
  stephen: [["2026-12-05", 5]],
  jordan: [["2026-12-04", 4], ["2026-12-05", 1]],
};
const SUNDAY: Record<string, [ISODate, number][]> = {
  chaz: [["2026-12-06", 6]],
  stephen: [["2026-12-06", 4]],
};

function build(scenario: DemoScenario): ClubData {
  const today = SCENARIOS.find((s) => s.id === scenario)!.today;
  const runs: Run[] = [];
  let n = 0;
  const add = (slug: string, date: ISODate, mi: number) => {
    if (date > today) return;
    n++;
    const ts = `${date}T13:00:00.000Z`;
    runs.push({
      id: `demo-run-${n}`, member_id: `demo-${slug}`, run_date: date, distance_mi: mi,
      duration_s: Math.round(mi * PACE[slug]), notes: null, client_id: `demo-client-${n}`,
      created_at: ts, updated_at: ts,
    });
  };
  if (scenario !== "empty") {
    for (const src of [HISTORY, LATE_WEEK, SUNDAY]) for (const [slug, list] of Object.entries(src)) for (const [d, mi] of list) add(slug, d, mi);
  }
  const goals: PersonalGoal[] =
    scenario === "empty"
      ? []
      : [
          { id: 1, member_id: "demo-jake", weekly_goal_mi: 15, set_at: "2026-11-10T18:00:00Z" },
          { id: 2, member_id: "demo-chaz", weekly_goal_mi: 20, set_at: "2026-11-10T18:00:00Z" },
          { id: 3, member_id: "demo-jordan", weekly_goal_mi: 20, set_at: "2026-11-10T18:00:00Z" },
        ];
  const badges: Badge[] = [];
  if (scenario !== "empty") {
    const b = (i: number, run: number, kind: Badge["kind"], wording: string, from: string, to: string) => {
      const r = runs[run];
      if (r) badges.push({ id: `demo-badge-${i}`, run_id: r.id, kind, wording, sender_id: `demo-${from}`, recipient_id: `demo-${to}`, created_at: r.created_at });
    };
    b(1, 0, "stay_in_motion", "Stay in Motion", "jake", "chaz");
    b(2, 0, "get_shit_on", "Get Shit On 💩", "jake", "jordan");
    b(3, 10, "stay_in_motion", "Attack Your Day", "chaz", "jake");
    b(4, 16, "stay_in_motion", "Go Get ’Em", "stephen", "jake");
    b(5, 16, "get_shit_on", "Get Shit On 💩", "stephen", "jake");
    b(6, 23, "stay_in_motion", "Stay in Motion", "jordan", "jake");
    b(7, 23, "get_shit_on", "Get Shit On 💩", "jordan", "chaz");
  }
  return {
    meId: "demo-jake",
    settings: { club_name: "Stay in Motion", season_start: "2026-11-16", default_team_goal_mi: 50, strava_club_url: null },
    members: MEMBERS.map((m) => ({ ...m })),
    runs,
    goals,
    teamGoals: [],
    badges,
    prefs: { member_id: "demo-jake", mute_trash_talk: false, last_seen_at: scenario === "empty" ? null : `${addDays(today, -1)}T23:00:00.000Z` },
  };
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class DemoBackend implements ClubBackend {
  readonly mode = "demo" as const;
  private data: ClubData;
  private listeners = new Set<() => void>();
  private seq = 1000;
  private todayDate: ISODate;

  constructor(public readonly scenario: DemoScenario = "midweek") {
    this.data = build(scenario);
    this.todayDate = SCENARIOS.find((s) => s.id === scenario)!.today;
  }

  today() {
    return this.todayDate;
  }

  now() {
    return new Date(zonedMidnight(this.todayDate).getTime() + 18 * 3_600_000); // 6pm Central
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }

  private me() {
    return this.data.meId;
  }

  private validate(input: Omit<RunInput, "client_id">) {
    // Demo-only test hook: lets the preview simulate a server failure on the next save.
    const w = typeof window !== "undefined" ? (window as unknown as { __demoFailNextSave?: boolean }) : null;
    if (w?.__demoFailNextSave) { w.__demoFailNextSave = false; throw new BackendError("Server error. Your run isn't saved — retry.", true); }
    if (!(input.distance_mi > 0 && input.distance_mi <= 100)) throw new BackendError("Some values are out of range.", false);
    if (!(input.duration_s > 0 && input.duration_s <= 86400)) throw new BackendError("Some values are out of range.", false);
    if (input.duration_s < input.distance_mi * 150) throw new BackendError("That pace looks off — check miles and time.", false);
    if (input.run_date > addDays(this.todayDate, 1)) throw new BackendError("That date is in the future.", false);
  }

  async load() {
    await wait(250);
    return clone(this.data);
  }

  async logRun(input: RunInput) {
    await wait(300);
    const existing = this.data.runs.find((r) => r.client_id === input.client_id);
    if (existing) return clone(existing);
    this.validate(input);
    const now = new Date().toISOString();
    const run: Run = { ...input, id: `demo-run-${++this.seq}`, member_id: this.me(), created_at: now, updated_at: now };
    this.data.runs.push(run);
    this.emit();
    return clone(run);
  }

  async updateRun(id: string, patch: Omit<RunInput, "client_id">) {
    await wait(250);
    const run = this.data.runs.find((r) => r.id === id && r.member_id === this.me());
    if (!run) throw new BackendError("You don't have permission to do that.", false);
    this.validate(patch);
    Object.assign(run, patch, { updated_at: new Date().toISOString() });
    this.emit();
    return clone(run);
  }

  async deleteRun(id: string) {
    await wait(250);
    const i = this.data.runs.findIndex((r) => r.id === id && r.member_id === this.me());
    if (i < 0) throw new BackendError("Run not found or not yours.", false);
    this.data.runs.splice(i, 1);
    this.photos.delete(id);
    this.data.badges = this.data.badges.filter((b) => b.run_id !== id);
    this.emit();
  }

  async sendBadge(input: BadgeInput) {
    await wait(200);
    const run = this.data.runs.find((r) => r.id === input.run_id);
    if (!run || run.member_id !== this.me()) throw new BackendError("You don't have permission to do that.", false);
    if (input.recipient_id === this.me()) throw new BackendError("Badges go to someone else.", false);
    if (!this.data.members.some((m) => m.id === input.recipient_id && m.active)) throw new BackendError("Not a current member.", false);
    if (this.data.badges.some((b) => b.run_id === input.run_id && b.kind === input.kind)) return; // idempotent
    this.data.badges.push({ ...input, id: `demo-badge-${++this.seq}`, sender_id: this.me(), created_at: new Date().toISOString() });
    this.emit();
  }

  async setPersonalGoal(miles: number) {
    await wait(200);
    this.data.goals.push({ id: ++this.seq, member_id: this.me(), weekly_goal_mi: miles, set_at: new Date().toISOString() });
    this.emit();
  }

  async setTeamGoal(ws: ISODate, miles: number) {
    await wait(200);
    const w = weekStart(ws);
    this.data.teamGoals = this.data.teamGoals.filter((g) => g.week_start !== w).concat({ week_start: w, goal_mi: miles });
    this.emit();
  }

  async updateSettings(patch: Partial<ClubData["settings"]>) {
    await wait(200);
    Object.assign(this.data.settings, patch);
    this.emit();
  }

  async updateMember(id: string, patch: Partial<Member>) {
    await wait(200);
    const m = this.data.members.find((x) => x.id === id);
    if (m) Object.assign(m, patch);
    this.emit();
  }

  async memberStatus(): Promise<MemberAdminStatus[]> {
    return this.data.members.map((m) => ({ member_id: m.id, email_masked: `${m.slug[0]}•••@example.test`, linked: true }));
  }

  async setMemberEmail() {
    await wait(200);
  }

  async setPrefs(patch: PrefsPatch) {
    const p = this.data.prefs ?? { member_id: this.me(), mute_trash_talk: false, last_seen_at: null };
    this.data.prefs = { ...p, ...patch };
  }

  // ---- Private spaces (owner-only; the demo plays Jake) ----
  private priv: PrivateData = {
    gratitude: [],
    shares: [{ entry_id: "demo-g-chaz", member_id: "demo-chaz", entry_date: "2026-12-02", share1: true, share2: false, text1: "Dad came to watch my long run", text2: null, shared_at: "2026-12-02T23:00:00.000Z" }],
    poops: [],
    vents: [],
  };

  private failHook() {
    const w = typeof window !== "undefined" ? (window as unknown as { __demoFailNextSave?: boolean }) : null;
    if (w?.__demoFailNextSave) { w.__demoFailNextSave = false; throw new BackendError("Server error. Nothing was saved — retry.", true); }
  }

  async loadPrivate() {
    await wait(150);
    const me = this.me();
    return clone({ ...this.priv, gratitude: this.priv.gratitude.filter((g) => g.member_id === me), poops: this.priv.poops.filter((p) => p.member_id === me), vents: this.priv.vents.filter((v) => v.member_id === me) });
  }

  async saveGratitude(input: GratitudeInput, id?: string) {
    await wait(150);
    this.failHook();
    if (!input.item1.trim() && !input.item2.trim()) throw new BackendError("Write at least one thing.", false);
    const now = new Date().toISOString();
    let e: GratitudeEntry | undefined;
    if (id) {
      e = this.priv.gratitude.find((g) => g.id === id && g.member_id === this.me());
      if (!e) throw new BackendError("You don't have permission to do that.", false);
      Object.assign(e, input, { updated_at: now });
      const s = this.priv.shares.find((x) => x.entry_id === id);
      if (s) {
        const s1 = s.share1 && !!e.item1.trim(), s2 = s.share2 && !!e.item2.trim();
        if (!s1 && !s2) this.priv.shares = this.priv.shares.filter((x) => x !== s);
        else Object.assign(s, { share1: s1, share2: s2, text1: s1 ? e.item1 : null, text2: s2 ? e.item2 : null, entry_date: e.entry_date });
      }
    } else {
      e = { ...input, id: `demo-g-${++this.seq}`, member_id: this.me(), created_at: now, updated_at: now };
      this.priv.gratitude.push(e);
    }
    return clone(e);
  }

  async deleteGratitude(id: string) {
    await wait(120);
    this.priv.gratitude = this.priv.gratitude.filter((g) => !(g.id === id && g.member_id === this.me()));
    this.priv.shares = this.priv.shares.filter((s) => s.entry_id !== id || s.member_id !== this.me());
  }

  async shareGratitude(id: string, share1: boolean, share2: boolean) {
    await wait(120);
    const e = this.priv.gratitude.find((g) => g.id === id && g.member_id === this.me());
    if (!e) throw new BackendError("You don't have permission to do that.", false);
    const s1 = share1 && !!e.item1.trim(), s2 = share2 && !!e.item2.trim();
    this.priv.shares = this.priv.shares.filter((s) => s.entry_id !== id);
    if (s1 || s2) this.priv.shares.push({ entry_id: id, member_id: e.member_id, entry_date: e.entry_date, share1: s1, share2: s2, text1: s1 ? e.item1 : null, text2: s2 ? e.item2 : null, shared_at: new Date().toISOString() });
  }

  async unshareGratitude(id: string) {
    await wait(120);
    this.priv.shares = this.priv.shares.filter((s) => !(s.entry_id === id && s.member_id === this.me()));
  }

  async savePoop(input: PoopInput, id?: string) {
    await wait(150);
    this.failHook();
    if ((input.est_weight == null) !== (input.weight_unit == null)) throw new BackendError("Pick a unit for the weight.", false);
    const now = new Date().toISOString();
    let p: PoopEntry | undefined;
    if (id) {
      p = this.priv.poops.find((x) => x.id === id && x.member_id === this.me());
      if (!p) throw new BackendError("You don't have permission to do that.", false);
      Object.assign(p, input, { updated_at: now });
    } else {
      p = { ...input, id: `demo-p-${++this.seq}`, member_id: this.me(), created_at: now, updated_at: now };
      this.priv.poops.push(p);
    }
    return clone(p);
  }

  async deletePoop(id: string) {
    await wait(120);
    this.priv.poops = this.priv.poops.filter((p) => !(p.id === id && p.member_id === this.me()));
  }

  async saveVent(body: string) {
    await wait(150);
    this.failHook();
    if (!body.trim()) throw new BackendError("Nothing to save.", false);
    const v: VentNote = { id: `demo-v-${++this.seq}`, member_id: this.me(), body, created_at: new Date().toISOString() };
    this.priv.vents.push(v);
    return clone(v);
  }

  async deleteVent(id: string) {
    await wait(120);
    this.priv.vents = this.priv.vents.filter((v) => !(v.id === id && v.member_id === this.me()));
  }

  // ---- Run Camera Roll (in-memory; object URLs stand in for signed links) ----
  private photos = new Map<string, RunPhoto>();

  async listPhotos() {
    await wait(120);
    const dateOf = (id: string) => this.data.runs.find((r) => r.id === id)?.run_date;
    return [...this.photos.values()]
      .filter((p) => dateOf(p.run_id))
      .map((p) => ({ ...p, run_date: dateOf(p.run_id)! }))
      .sort((a, b) => (a.run_date === b.run_date ? b.updated_at.localeCompare(a.updated_at) : b.run_date.localeCompare(a.run_date)));
  }

  async saveRunPhoto(runId: string, jpeg: Blob, width: number, height: number) {
    await wait(200);
    this.failHook();
    const run = this.data.runs.find((r) => r.id === runId);
    if (!run || run.member_id !== this.me()) throw new BackendError("You don't have permission to do that.", false);
    if (jpeg.type !== "image/jpeg") throw new BackendError("Photos must be JPEG.", false);
    const w = typeof window !== "undefined" ? (window as unknown as { __lastPhotoBlob?: Blob }) : null;
    if (w) w.__lastPhotoBlob = jpeg; // demo-only test hook: lets tests inspect exactly what would be uploaded
    const old = this.photos.get(runId);
    if (old) URL.revokeObjectURL(old.url);
    const now = new Date().toISOString();
    this.photos.set(runId, { run_id: runId, member_id: this.me(), path: `${this.me()}/${runId}-demo${++this.seq}.jpg`, url: URL.createObjectURL(jpeg), width, height, run_date: run.run_date, updated_at: now });
    this.emit();
  }

  async deleteRunPhoto(runId: string) {
    await wait(120);
    const p = this.photos.get(runId);
    if (!p || p.member_id !== this.me()) throw new BackendError("Photo not found or not yours.", false);
    URL.revokeObjectURL(p.url);
    this.photos.delete(runId);
    this.emit();
  }

  // ---- Morning Boost (in-memory) ----
  pushSubs: PushSub[] = [];

  async pushPublicKey() {
    // A syntactically valid P-256 public key for demo/test subscriptions.
    return "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
  }

  async savePushSubscription(sub: PushSub) {
    await wait(80);
    this.failHook();
    this.pushSubs = this.pushSubs.filter((s) => s.endpoint !== sub.endpoint).concat(sub);
  }

  async deletePushSubscription(endpoint: string) {
    await wait(80);
    this.pushSubs = this.pushSubs.filter((s) => s.endpoint !== endpoint);
  }

  subscribe(onChange: () => void, onStatus: (live: boolean) => void) {
    this.listeners.add(onChange);
    onStatus(false); // demo has no other phones — never show a live indicator
    return () => {
      this.listeners.delete(onChange);
    };
  }

  async signOut() {}
}
