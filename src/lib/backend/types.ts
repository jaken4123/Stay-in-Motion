import type { ISODate } from "../dates";
import type { BadgeKind, ClubData, ClubSettings, GratitudeEntry, Member, MemberPrefs, PoopEntry, PrivateData, PushSub, Run, RunPhoto, VentNote, WeightUnit } from "../types";

export type RunInput = {
  client_id: string;
  run_date: ISODate;
  distance_mi: number;
  duration_s: number;
  notes: string | null;
};

export type BadgeInput = {
  run_id: string;
  kind: BadgeKind;
  wording: string;
  recipient_id: string;
};

export type GratitudeInput = { entry_date: ISODate; item1: string; item2: string };
export type PoopInput = { logged_at: string; place: string; est_weight: number | null; weight_unit: WeightUnit | null };
export type PrefsPatch = Partial<Pick<MemberPrefs, "mute_trash_talk" | "last_seen_at" | "poop_log_enabled" | "vent_room_enabled" | "vent_room_name" | "morning_boost_enabled">>;

export type MemberAdminStatus = { member_id: string; email_masked: string | null; linked: boolean };

export class BackendError extends Error {
  constructor(message: string, public readonly retryable = true) {
    super(message);
  }
}

export interface ClubBackend {
  readonly mode: "live" | "demo";
  /** Club "today" (America/Chicago), overridable in demo previews. */
  today(): ISODate;
  /** Current instant, consistent with today() (fixed in demo previews). */
  now(): Date;
  load(): Promise<ClubData>;
  /** Idempotent on client_id: a retry or double tap returns the same run. */
  logRun(input: RunInput): Promise<Run>;
  updateRun(id: string, patch: Omit<RunInput, "client_id">): Promise<Run>;
  deleteRun(id: string): Promise<void>;
  /** Idempotent on (run_id, kind). */
  sendBadge(input: BadgeInput): Promise<void>;
  setPersonalGoal(miles: number): Promise<void>;
  setTeamGoal(weekStart: ISODate, miles: number): Promise<void>;
  updateSettings(patch: Partial<Pick<ClubSettings, "season_start" | "default_team_goal_mi" | "strava_club_url">>): Promise<void>;
  updateMember(id: string, patch: Partial<Pick<Member, "active" | "display_name" | "short_name">>): Promise<void>;
  memberStatus(): Promise<MemberAdminStatus[]>;
  setMemberEmail(memberId: string, email: string): Promise<void>;
  setPrefs(patch: PrefsPatch): Promise<void>;
  /** Owner-only data (gratitude, poop log, vent notes) + the crew's shared gratitude. */
  loadPrivate(): Promise<PrivateData>;
  saveGratitude(input: GratitudeInput, id?: string): Promise<GratitudeEntry>;
  deleteGratitude(id: string): Promise<void>;
  /** Shares only the chosen items; both false = unshare. */
  shareGratitude(id: string, share1: boolean, share2: boolean): Promise<void>;
  unshareGratitude(id: string): Promise<void>;
  savePoop(input: PoopInput, id?: string): Promise<PoopEntry>;
  deletePoop(id: string): Promise<void>;
  saveVent(body: string): Promise<VentNote>;
  deleteVent(id: string): Promise<void>;
  /** Run Camera Roll: the crew's photos, newest run date first. */
  listPhotos(): Promise<RunPhoto[]>;
  /** Adds or replaces the photo for one of your own runs. `jpeg` must already be re-encoded (no metadata). */
  saveRunPhoto(runId: string, jpeg: Blob, width: number, height: number): Promise<void>;
  deleteRunPhoto(runId: string): Promise<void>;
  /** Morning Boost: public half of the server's push key (null until the server has made one). */
  pushPublicKey(): Promise<string | null>;
  savePushSubscription(sub: PushSub): Promise<void>;
  deletePushSubscription(endpoint: string): Promise<void>;
  /** Live updates from other phones. Returns an unsubscribe function. */
  subscribe(onChange: () => void, onStatus: (live: boolean) => void): () => void;
  signOut(): Promise<void>;
}
