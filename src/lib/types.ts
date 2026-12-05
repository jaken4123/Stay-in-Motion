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
  /** Private toggles: only the owner can ever read these. */
  poop_log_enabled?: boolean;
  vent_room_enabled?: boolean;
  vent_room_name?: string | null;
  /** Opt-in 7am notification. Off by default. */
  morning_boost_enabled?: boolean;
};

export type GratitudeEntry = {
  id: string;
  member_id: string;
  entry_date: ISODate;
  item1: string;
  item2: string;
  created_at: string;
  updated_at: string;
};

/** What the crew sees: only the items the author chose to share. */
export type GratitudeShare = {
  entry_id: string;
  member_id: string;
  entry_date: ISODate;
  share1: boolean;
  share2: boolean;
  text1: string | null;
  text2: string | null;
  shared_at: string;
};

export type WeightUnit = "oz" | "lb" | "g" | "kg";

export type PoopEntry = {
  id: string;
  member_id: string;
  logged_at: string; // ISO timestamp
  place: string;
  est_weight: number | null;
  weight_unit: WeightUnit | null;
  created_at: string;
  updated_at: string;
};

export type VentNote = { id: string; member_id: string; body: string; created_at: string };

/** Loaded on demand (not with the dashboard) so the run logger stays fast. */
export type PrivateData = {
  gratitude: GratitudeEntry[];
  shares: GratitudeShare[];
  poops: PoopEntry[];
  vents: VentNote[];
};

/** One photo per run, kept in a private bucket and shown via short-lived signed links. */
export type RunPhoto = {
  run_id: string;
  member_id: string;
  path: string;
  url: string;
  width: number;
  height: number;
  run_date: ISODate;
  updated_at: string;
};

/** A phone/browser that turned on Morning Boost. */
export type PushSub = { endpoint: string; p256dh: string; auth: string; time_zone: string };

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
