// Turns raw club data into exactly what the screens display. Pure + tested,
// so every number on screen traces back to saved runs.

import { type ISODate, addDays, fmtWeekRange, weekStart, weekdayIndex, DOW_NAMES } from "./dates";
import { battlesForWeek, clubWeekNumber, type Battle } from "./battles";
import {
  currentGoal, dailySeries, goalProgress, leaderboard, lockedGoal, sumMiles, teamGoalFor, weekToDateChange,
  type GoalProgress,
} from "./stats";
import type { BadgeKind, ClubData, Member } from "./types";

export type RunnerCard = {
  member: Member;
  rank: number;
  miles: number;
  progress: GoalProgress;
  pendingGoal: number | null; // set but not locked yet (starts next Monday)
  spark: number[]; // last 7 days, oldest first
};

export function badgeTotals(data: ClubData, memberId: string) {
  const count = (kind: BadgeKind, field: "recipient_id" | "sender_id") =>
    data.badges.filter((b) => b.kind === kind && b[field] === memberId).length;
  return {
    receivedSim: count("stay_in_motion", "recipient_id"),
    receivedGso: count("get_shit_on", "recipient_id"),
    sentSim: count("stay_in_motion", "sender_id"),
    sentGso: count("get_shit_on", "sender_id"),
  };
}

export function home(data: ClubData, today: ISODate, now: Date | null = null) {
  const ws = weekStart(today);
  const active = data.members.filter((m) => m.active);
  const ids = active.map((m) => m.id);
  const teamSet = new Set(ids);
  const weekNumber = clubWeekNumber(data.settings.season_start, ws);
  const teamGoal = teamGoalFor(ws, data.teamGoals, data.settings.default_team_goal_mi);
  const teamMiles = sumMiles(data.runs, ws, today, teamSet);
  const teamProgress = goalProgress(teamMiles, teamGoal);
  const teamChange = weekToDateChange(data.runs, today, teamSet, now);

  const standings = leaderboard(data.runs, ids, ws, today);
  const runners: RunnerCard[] = standings.map((s) => {
    const member = active.find((m) => m.id === s.memberId)!;
    const locked = lockedGoal(data.goals, member.id, ws);
    const latest = currentGoal(data.goals, member.id);
    return {
      member,
      rank: s.rank,
      miles: s.miles,
      progress: goalProgress(s.miles, locked),
      pendingGoal: locked == null && latest ? latest.weekly_goal_mi : null,
      spark: dailySeries(data.runs, addDays(today, -6), 7, new Set([member.id])).map((p) => p.miles),
    };
  });

  const battles = battlesForWeek(data.members, ws, data.settings.season_start, data.runs, data.goals, today);
  const myBattle = battles.find((b) => b.a.member.id === data.meId || b.b.member.id === data.meId) ?? null;

  return {
    ws,
    weekNumber,
    weekLabel: weekNumber >= 1 ? `Week ${String(weekNumber).padStart(2, "0")}` : `Season starts ${data.settings.season_start}`,
    rangeLabel: fmtWeekRange(ws),
    teamGoal,
    teamMiles,
    teamProgress,
    teamChange,
    changeLabel: `vs last ${weekdayIndex(today) === 0 ? "Mon" : `Mon–${DOW_NAMES[weekdayIndex(today)]}`}`,
    runners,
    battles,
    myBattle,
    hasAnyRuns: data.runs.length > 0,
  };
}

export type Recap = {
  ws: ISODate;
  teamMiles: number;
  teamGoal: number;
  teamReached: boolean;
  goalsCompleted: { member: Member; pct: number }[];
  battles: Battle[];
};

/** Sunday recap (current week) on Sunday, last week's on Monday. */
export function recap(data: ClubData, today: ISODate): Recap | null {
  const dow = weekdayIndex(today);
  if (dow !== 6 && dow !== 0) return null;
  const ws = dow === 6 ? weekStart(today) : addDays(weekStart(today), -7);
  const through = dow === 6 ? today : addDays(ws, 6);
  const active = data.members.filter((m) => m.active);
  const teamMiles = sumMiles(data.runs, ws, through, new Set(active.map((m) => m.id)));
  const teamGoal = teamGoalFor(ws, data.teamGoals, data.settings.default_team_goal_mi);
  const goalsCompleted = active.flatMap((m) => {
    const g = lockedGoal(data.goals, m.id, ws);
    const p = goalProgress(sumMiles(data.runs, ws, through, new Set([m.id])), g);
    return p.kind === "set" && p.reached ? [{ member: m, pct: p.pct }] : [];
  });
  return {
    ws,
    teamMiles,
    teamGoal,
    teamReached: teamMiles >= teamGoal,
    goalsCompleted,
    battles: battlesForWeek(data.members, ws, data.settings.season_start, data.runs, data.goals, today),
  };
}

/** One real thing that happened since the last visit, or null. */
export function sinceLastVisit(data: ClubData, today: ISODate): string | null {
  const last = data.prefs?.last_seen_at;
  if (!last) return null;
  const lastDate = last.slice(0, 10);
  const me = data.meId;
  const name = (id: string) => data.members.find((m) => m.id === id)?.short_name ?? "Someone";

  // A matchup finished since last visit
  const ws = weekStart(today);
  if (lastDate < ws && weekStart(lastDate) < ws) {
    const prev = battlesForWeek(data.members, addDays(ws, -7), data.settings.season_start, data.runs, data.goals, today);
    const mine = prev.find((b) => b.a.member.id === me || b.b.member.id === me);
    if (mine && (mine.status === "finished" || mine.status === "tied")) {
      return mine.status === "tied"
        ? `Last week's matchup ended in a tie.`
        : `Last week's matchup is final: ${name(mine.leaderId!)} won by ${mine.marginPts} pts.`;
    }
  }

  // Team goal crossed by runs logged since last visit
  const h = home(data, today);
  const newRuns = data.runs.filter((r) => r.created_at > last && r.run_date >= h.ws);
  if (h.teamProgress.kind === "set" && h.teamProgress.reached && newRuns.length > 0) {
    const before = h.teamMiles - newRuns.reduce((s, r) => s + r.distance_mi, 0);
    if (before < h.teamGoal) return `The team hit the ${h.teamGoal} mi weekly goal.`;
  }

  const newBadges = data.badges.filter((b) => b.recipient_id === me && b.created_at > last);
  const visible = data.prefs?.mute_trash_talk ? newBadges.filter((b) => b.kind !== "get_shit_on") : newBadges;
  if (visible.length > 0) return `You received ${visible.length} new badge${visible.length > 1 ? "s" : ""}.`;

  const others = data.runs.filter((r) => r.created_at > last && r.member_id !== me);
  if (others.length > 0) {
    const mi = others.reduce((s, r) => s + Math.round(r.distance_mi * 100), 0) / 100;
    return `${others.length} new run${others.length > 1 ? "s" : ""} from the crew · ${mi.toFixed(1)} mi.`;
  }
  return null;
}
