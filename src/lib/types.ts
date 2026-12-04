import type { ISODate } from "./dates";

export type Member = {
  id: string;
  slug: string;
  display_name: string;
  short_name: string;
  initials: string;
  color: string;
  rotation_slot: number;
  is_admin: boolean;
  active: boolean;
};

export type Run = {
  id: string;
  member_id: string;
  run_date: ISODate;
  distance_mi: number;
  duration_s: number;
  notes: string | null;
  client_id: string;
  created_at: string;
  updated_at: string;
};

export type PersonalGoal = {
  id: number;
  member_id: string;
  weekly_goal_mi: number;
  set_at: string; // ISO timestamp
};

export type TeamGoal = { week_start: ISODate; goal_mi: number };

export type ClubSettings = {
  club_name: string;
  season_start: ISODate;
  default_team_goal_mi: number;
  strava_club_url: string | null;
};

export type BadgeKind = "stay_in_motion" | "get_shit_on";

export const POSITIVE_WORDINGS = ["Stay in Motion", "Attack Your Day", "Go Get ’Em"] as const;
export const TRASH_WORDING = "Get Shit On 💩" as const;

export type Badge = {
  id: string;
  run_id: string;
  kind: BadgeKind;
  wording: string;
  sender_id: string;
  recipient_id: string;
  created_at: string;
};

export type MemberPrefs = {
  member_id: string;
  mute_trash_talk: boolean;
  last_seen_at: string | null;
};

export type ClubData = {
  settings: ClubSettings;
  members: Member[];
  runs: Run[];
  goals: PersonalGoal[];
  teamGoals: TeamGoal[];
  badges: Badge[];
  prefs: MemberPrefs | null;
  meId: string;
};
