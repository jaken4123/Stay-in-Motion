import type { ISODate } from "../dates";
import type { BadgeKind, ClubData, ClubSettings, Member, Run } from "../types";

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
  setPrefs(patch: { mute_trash_talk?: boolean; last_seen_at?: string }): Promise<void>;
  /** Live updates from other phones. Returns an unsubscribe function. */
  subscribe(onChange: () => void, onStatus: (live: boolean) => void): () => void;
  signOut(): Promise<void>;
}
