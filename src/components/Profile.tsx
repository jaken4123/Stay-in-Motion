"use client";
import { useEffect, useState, type ReactNode } from "react";
import { type ISODate, addDays, fmtLong, fmtShort, fmtWeekRange, weekStart } from "@/lib/dates";
import { currentGoal, formatDuration, formatPace, lockedGoal, sumMiles } from "@/lib/stats";
import { badgeTotals } from "@/lib/view";
import type { ClubData, Member, Run, RunPhoto } from "@/lib/types";
import { BackendError, type ClubBackend, type MemberAdminStatus } from "@/lib/backend/types";
import { BadgeCounters } from "./Home";
import { Avatar, GhostButton, Notice, PoopLabel, PrimaryButton, Segmented, Sheet, textTint } from "./ui";
import { PrivateTools } from "./Private";
import { AddPhotoButton, CameraRollView, PhotoSheet } from "./CameraRoll";
import { MorningBoost } from "./Boost";
import { StravaSettings } from "./Strava";
import { StravaTab } from "./StravaTab";
import { FeedbackButton } from "./Feedback";
import { InsightsView } from "./Insights";
import { ProfilePhotos, ProfileStats } from "./ProfilePhotos";

// ---------------------------------------------------------------- My runs
function WeeklyBars({ runs, today, color }: { runs: Run[]; today: ISODate; color: string }) {
  const weeks = Array.from({ length: 12 }, (_, i) => addDays(weekStart(today), -7 * (11 - i)));
  const vals = weeks.map((w) => sumMiles(runs, w, addDays(w, 6)));
  const max = Math.max(1, ...vals);
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="label">My miles · last 12 weeks</figcaption>
      <svg viewBox="0 0 340 90" className="w-full" role="img" aria-label={`Weekly miles: ${vals.map((v, i) => `${fmtShort(weeks[i])} ${v.toFixed(1)}`).join(", ")}`}>
        {vals.map((v, i) => {
          const h = (v / max) * 66;
          return (
            <g key={i}>
              <rect x={i * 28 + 4} y={72 - h} width={20} height={Math.max(v > 0 ? 1.5 : 0.75, h)} fill={i === 11 ? color : "#3B4554"} />
              {(i === 0 || i === 11 || i === 5) && <text x={i * 28 + 14} y={86} textAnchor="middle" fontSize={9} fill="#8B93A1">{fmtShort(weeks[i])}</text>}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

type PhotoProps = { backend: ClubBackend; photos: RunPhoto[] | null; photoError: string | null; reloadPhotos: () => Promise<void> };

export function RunsView({ data, today, onEdit, onEnergy, backend, photos, photoError, reloadPhotos }: { data: ClubData; today: ISODate; onEdit: (r: Run) => void; onEnergy: (r: Run) => void } & PhotoProps) {
  const me = data.members.find((m) => m.id === data.meId)!;
  const [view, setView] = useState<"runs" | "roll" | "insights">("runs");
  const [openPhoto, setOpenPhoto] = useState<RunPhoto | null>(null);
  const photoFor = (id: string) => photos?.find((p) => p.run_id === id);
  const mine = data.runs.filter((r) => r.member_id === data.meId).sort((a, b) => (a.run_date === b.run_date ? b.created_at.localeCompare(a.created_at) : b.run_date.localeCompare(a.run_date)));
  const groups = new Map<ISODate, Run[]>();
  for (const r of mine) {
    const w = weekStart(r.run_date);
    groups.set(w, [...(groups.get(w) ?? []), r]);
  }
  const unsent = (r: Run) => ["stay_in_motion", "get_shit_on"].filter((k) => !data.badges.some((b) => b.run_id === r.id && b.kind === k)).length;
  return (
    <div className="flex flex-col gap-6">
      <h1 className="num text-[30px] font-semibold tracking-wide">{view === "runs" ? "MY RUNS" : view === "roll" ? "CAMERA ROLL" : "INSIGHTS"}</h1>
      <Segmented label="Runs view" value={view} onChange={setView}
        options={[{ value: "runs", label: "My runs" }, { value: "roll", label: "Camera Roll" }, { value: "insights", label: "Insights" }]} />
      {view === "roll" && <CameraRollView data={data} backend={backend} photos={photos} error={photoError} reload={reloadPhotos} />}
      {view === "insights" && <InsightsView data={data} today={today} />}
      {view === "runs" && <>
      <WeeklyBars runs={mine} today={today} color={me.color} />
      {mine.length === 0 && <p className="text-[14px] text-muted">No runs yet. Your history will show up here after your first Log Run.</p>}
      {[...groups.entries()].map(([w, runs]) => (
        <section key={w} className="flex flex-col border-t border-line pt-4">
          <div className="mb-1 flex justify-between">
            <span className="label">{fmtWeekRange(w)}</span>
            <span className="label">{sumMiles(runs, w, addDays(w, 6)).toFixed(1)} mi</span>
          </div>
          {runs.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 py-2 last:border-0">
              <button onClick={() => onEdit(r)} className="flex min-h-11 flex-1 flex-col text-left" aria-label={`Edit run ${fmtLong(r.run_date)} ${r.distance_mi} miles`}>
                <span className="flex items-baseline gap-2">
                  <span className="num text-[22px] font-semibold">{r.distance_mi.toFixed(2)}</span>
                  <span className="text-[12px] text-muted">mi · {formatDuration(r.duration_s)} · {formatPace(r.distance_mi, r.duration_s)}</span>
                </span>
                <span className="text-[12px] text-muted">{fmtLong(r.run_date)}{r.notes ? ` · ${r.notes}` : ""}</span>
              </button>
              {unsent(r) > 0 && (
                <button onClick={() => onEnergy(r)} className="min-h-11 rounded-full border border-line-2 px-3 text-[12px] text-sub">
                  Send energy ({unsent(r)})
                </button>
              )}
              {photos && (photoFor(r.id) ? (
                <button onClick={() => setOpenPhoto(photoFor(r.id)!)} className="h-11 w-11 shrink-0 overflow-hidden rounded-[8px]" aria-label={`Photo from ${fmtLong(r.run_date)}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoFor(r.id)!.url} alt="" className="h-full w-full object-cover" />
                </button>
              ) : (
                <AddPhotoButton run={r} backend={backend} compact onSaved={() => void reloadPhotos()} />
              ))}
            </div>
          ))}
        </section>
      ))}
      </>}
      {openPhoto && <PhotoSheet photo={openPhoto} data={data} backend={backend} onClose={() => setOpenPhoto(null)} onChanged={() => void reloadPhotos()} />}
    </div>
  );
}

// ---------------------------------------------------------------- Inbox
function Inbox({ data }: { data: ClubData }) {
  const mute = data.prefs?.mute_trash_talk ?? false;
  const items = data.badges
    .filter((b) => b.recipient_id === data.meId && !(mute && b.kind === "get_shit_on"))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 50);
  const name = (id: string) => data.members.find((m) => m.id === id);
  return (
    <section aria-label="Badge inbox" className="flex flex-col gap-2 border-t border-line pt-5">
      <div className="label">Badge inbox</div>
      {items.length === 0 && <p className="text-[13px] text-muted">Nothing here yet. Badges from the crew land here after their runs.</p>}
      {items.map((b) => {
        const from = name(b.sender_id);
        return (
          <div key={b.id} className="flex items-center gap-3 py-1.5">
            {from && <Avatar m={from} size={28} />}
            <div className="flex-1 text-[14px]">
              <b>{b.kind === "get_shit_on" ? <>Get Shit On <PoopLabel /></> : b.wording}</b>
              <span className="text-muted"> from {from?.short_name ?? "a former member"}</span>
            </div>
            <span className="text-[12px] text-muted">{fmtShort(b.created_at.slice(0, 10))}</span>
          </div>
        );
      })}
      {mute && <p className="text-[12px] text-muted">Get Shit On alerts are muted. They still count on your profile.</p>}
    </section>
  );
}

// ---------------------------------------------------------------- Me
/** Slim one-line badge totals for the profile (photos stay the star). */
export function BadgeStrip({ sim, gso }: { sim: number; gso: number }) {
  const cell = (label: ReactNode, n: number) => (
    <div className="flex flex-1 items-center justify-between gap-2 rounded-[12px] border border-line px-3 py-2">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</span>
      <span className="num text-[20px] font-semibold leading-none" style={{ color: n > 0 ? "#F8FAFC" : "var(--color-muted)" }}>{n}</span>
    </div>
  );
  return (
    <div className="flex gap-2" aria-label="Badges received">
      {cell("Stay in Motion", sim)}
      {cell(<>Get Shit On <PoopLabel /></>, gso)}
    </div>
  );
}

export function MeView({ data, today, backend, refresh, onAdmin, photos, photoError, reloadPhotos }: { data: ClubData; today: ISODate; backend: ClubBackend; refresh: () => void; onAdmin: () => void } & Omit<PhotoProps, "backend">) {
  const [tab, setTab] = useState<"photos" | "private" | "strava" | "details">("photos");
  const me = data.members.find((m) => m.id === data.meId)!;
  const t = badgeTotals(data, me.id);
  const ws = weekStart(today);
  const locked = lockedGoal(data.goals, me.id, ws);
  const latest = currentGoal(data.goals, me.id);
  const [goal, setGoal] = useState(latest ? String(latest.weekly_goal_mi) : "");
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function saveGoal() {
    const g = Number(goal);
    if (!(g > 0 && g <= 300)) return setMsg({ tone: "error", text: "Goal must be between 0 and 300 miles." });
    setBusy(true);
    try {
      await backend.setPersonalGoal(Math.round(g * 100) / 100);
      setMsg({ tone: "ok", text: `Saved. ${g} mi locks in at Monday 00:00 Central for next week's battle.` });
      refresh();
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof BackendError ? e.message : "Couldn't save. Retry." });
    } finally {
      setBusy(false);
    }
  }

  async function toggleMute() {
    await backend.setPrefs({ mute_trash_talk: !(data.prefs?.mute_trash_talk ?? false) });
    refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center gap-3">
        <Avatar m={me} size={64} />
        <div className="min-w-0 flex-1">
          <h1 className="num text-[28px] font-semibold leading-none" style={{ color: textTint(me.color) }}>{me.display_name}</h1>
          <div className="text-[12px] text-muted">{me.is_admin ? "Club admin" : "Founding member"}</div>
        </div>
        <FeedbackButton data={data} backend={backend} />
      </header>
      <ProfileStats data={data} memberId={me.id} photos={photos} />
      <Segmented label="Profile view" value={tab} onChange={setTab}
        options={[{ value: "photos", label: "Photos" }, { value: "private", label: "🔒 Private" }, ...(backend.mode === "live" ? [{ value: "strava" as const, label: "Strava" }] : []), { value: "details", label: "Settings" }]} />
      {tab === "photos" && <>
      <ProfilePhotos data={data} backend={backend} memberId={me.id} photos={photos} error={photoError} reload={reloadPhotos} />
      <div className="flex flex-col gap-2">
        <BadgeStrip sim={t.receivedSim} gso={t.receivedGso} />
        <div className="text-[11px] text-muted">Sent: {t.sentSim} Stay in Motion · {t.sentGso} Get Shit On. Badges never affect miles, goals or battles.</div>
      </div>
      </>}
      {tab === "private" && <PrivateTools club={data} backend={backend} refresh={refresh} />}
      {tab === "strava" && <StravaTab data={data} today={today} backend={backend} refresh={refresh} />}
      {tab === "details" && <>

      <section className="flex flex-col gap-2 border-t border-line pt-5">
        <div className="label">Weekly goal</div>
        <div className="text-[13px] text-sub">
          This week: {locked == null ? "no goal locked — this week's battle shows Goal not set" : `${locked} mi (locked)`}
        </div>
        <div className="flex gap-2">
          <input aria-label="Weekly goal in miles" inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. 15"
            className="num h-12 min-w-0 flex-1 rounded-[12px] border border-line-2 bg-ink px-3 text-[22px] outline-none focus:border-fg" />
          <GhostButton onClick={() => void saveGoal()} disabled={busy}>{busy ? "Saving…" : "Save"}</GhostButton>
        </div>
        <p className="text-[12px] text-muted">A new goal applies from the next Monday so battles stay fair. Pick something sustainable — recovery counts.</p>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      </section>

      <Inbox data={data} />

      <section className="flex flex-col gap-2 border-t border-line pt-5">
        <div className="label">Settings</div>
        <MorningBoost data={data} backend={backend} refresh={refresh} />
        <StravaSettings backend={backend} />
        <label className="flex min-h-11 items-center justify-between text-[14px]">
          Mute Get Shit On alerts
          <input type="checkbox" checked={data.prefs?.mute_trash_talk ?? false} onChange={() => void toggleMute()} className="h-5 w-5 accent-[#3DFF8F]" />
        </label>
        {data.settings.strava_club_url && (
          <a href={data.settings.strava_club_url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center text-[14px] text-sub underline">
            Our Strava club (separate from club mileage)
          </a>
        )}
        {me.is_admin && <GhostButton onClick={onAdmin}>Club admin</GhostButton>}
        {backend.mode === "live" && <GhostButton onClick={() => void backend.signOut().then(() => (window.location.href = "/login"))}>Sign out</GhostButton>}
      </section>
      </>}
    </div>
  );
}

// ---------------------------------------------------------------- Runner profile
export function RunnerSheet({ data, today, memberId, onClose, backend, photos, photoError, reloadPhotos }: { data: ClubData; today: ISODate; memberId: string | null; onClose: () => void } & PhotoProps) {
  const m = data.members.find((x) => x.id === memberId);
  if (!m) return null;
  const t = badgeTotals(data, m.id);
  const ws = weekStart(today);
  const runs = data.runs.filter((r) => r.member_id === m.id).sort((a, b) => b.run_date.localeCompare(a.run_date)).slice(0, 6);
  const goal = lockedGoal(data.goals, m.id, ws);
  return (
    <Sheet open onClose={onClose} title={m.display_name}>
      <div className="flex flex-col gap-5">
        <div className="flex items-baseline justify-between">
          <span className="num text-[40px] font-semibold">{sumMiles(data.runs, ws, today, new Set([m.id])).toFixed(1)} mi</span>
          <span className="text-[13px] text-muted">this week · {goal == null ? "Goal not set" : `goal ${goal} mi`}</span>
        </div>
        <ProfileStats data={data} memberId={m.id} photos={photos} />
        <div className="flex flex-col gap-2">
          <div className="label">Photos</div>
          <ProfilePhotos data={data} backend={backend} memberId={m.id} photos={photos} error={photoError} reload={reloadPhotos} />
        </div>
        <BadgeCounters sim={t.receivedSim} gso={t.receivedGso} compact />
        <div className="flex flex-col">
          <div className="label mb-1">Recent runs</div>
          {runs.length === 0 && <p className="text-[13px] text-muted">No runs yet.</p>}
          {runs.map((r) => (
            <div key={r.id} className="flex justify-between border-b border-line/60 py-2 text-[13px] last:border-0">
              <span>{fmtLong(r.run_date)}</span>
              <span className="text-muted">{r.distance_mi.toFixed(2)} mi · {formatPace(r.distance_mi, r.duration_s)}</span>
            </div>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Admin
export function AdminSheet({ open, data, today, backend, refresh, onClose }: { open: boolean; data: ClubData; today: ISODate; backend: ClubBackend; refresh: () => void; onClose: () => void }) {
  const ws = weekStart(today);
  const teamGoal = data.teamGoals.find((g) => g.week_start === ws)?.goal_mi ?? data.settings.default_team_goal_mi;
  const [tg, setTg] = useState(String(teamGoal));
  const [def, setDef] = useState(String(data.settings.default_team_goal_mi));
  const [season, setSeason] = useState(data.settings.season_start);
  const [strava, setStrava] = useState(data.settings.strava_club_url ?? "");
  const [status, setStatus] = useState<MemberAdminStatus[]>([]);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (open) backend.memberStatus().then(setStatus).catch(() => setStatus([]));
  }, [open, backend]);

  async function run(label: string, fn: () => Promise<void>) {
    setMsg(null);
    try {
      await fn();
      setMsg({ tone: "ok", text: `${label} saved.` });
      refresh();
      setStatus(await backend.memberStatus());
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof BackendError ? e.message : "Couldn't save. Retry." });
    }
  }

  const field = "h-11 w-full min-w-0 rounded-[10px] border border-line-2 bg-ink px-3 text-[15px] outline-none focus:border-fg";
  return (
    <Sheet open={open} onClose={onClose} title="Club admin">
      <div className="flex flex-col gap-5 text-[14px]">
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <section className="flex flex-col gap-2">
          <div className="label">Team challenge · {fmtWeekRange(ws)}</div>
          <div className="flex gap-2">
            <input className={field} inputMode="decimal" value={tg} onChange={(e) => setTg(e.target.value)} aria-label="This week's team goal in miles" />
            <GhostButton onClick={() => void run("Team goal", () => backend.setTeamGoal(ws, Number(tg)))} disabled={!(Number(tg) > 0)}>Save</GhostButton>
          </div>
          <div className="flex gap-2">
            <input className={field} inputMode="decimal" value={def} onChange={(e) => setDef(e.target.value)} aria-label="Default weekly team goal" />
            <GhostButton onClick={() => void run("Default goal", () => backend.updateSettings({ default_team_goal_mi: Number(def) }))} disabled={!(Number(def) > 0)}>Default</GhostButton>
          </div>
        </section>
        <section className="flex flex-col gap-2">
          <div className="label">Season start (a Monday) · sets Week 01 and the rotation</div>
          <div className="flex gap-2">
            <input type="date" className={field} value={season} onChange={(e) => setSeason(e.target.value)} />
            <GhostButton onClick={() => void run("Season start", () => backend.updateSettings({ season_start: season }))}
              disabled={weekStart(season) !== season}>Save</GhostButton>
          </div>
        </section>
        <section className="flex flex-col gap-2">
          <div className="label">Strava club link (optional, link only)</div>
          <div className="flex gap-2">
            <input className={field} placeholder="https://www.strava.com/clubs/…" value={strava} onChange={(e) => setStrava(e.target.value)} />
            <GhostButton onClick={() => void run("Strava link", () => backend.updateSettings({ strava_club_url: strava.trim() || null }))}>Save</GhostButton>
          </div>
        </section>
        <section className="flex flex-col gap-3">
          <div className="label">Members · emails stay private (masked)</div>
          {data.members.map((m: Member) => {
            const s = status.find((x) => x.member_id === m.id);
            return (
              <div key={m.id} className="flex flex-col gap-2 rounded-[12px] border border-line p-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2"><Avatar m={m} size={26} />{m.display_name}</span>
                  <label className="flex min-h-11 items-center gap-2 text-[12px] text-muted">
                    Active
                    <input type="checkbox" checked={m.active} disabled={m.id === data.meId}
                      onChange={() => void run(m.short_name, () => backend.updateMember(m.id, { active: !m.active }))} className="h-5 w-5" />
                  </label>
                </div>
                <div className="text-[12px] text-muted">{s?.email_masked ?? "No email on file"} · {s?.linked ? "signed in" : "not signed in yet"}</div>
                <div className="flex gap-2">
                  <input className={field} type="email" autoComplete="off" placeholder="Replace Google email" value={emails[m.id] ?? ""}
                    onChange={(e) => setEmails((x) => ({ ...x, [m.id]: e.target.value }))} />
                  <GhostButton disabled={!/^\S+@\S+\.\S+$/.test(emails[m.id] ?? "")}
                    onClick={() => void run(`${m.short_name}'s email`, async () => { await backend.setMemberEmail(m.id, emails[m.id]); setEmails((x) => ({ ...x, [m.id]: "" })); })}>Set</GhostButton>
                </div>
              </div>
            );
          })}
          <p className="text-[12px] text-muted">Admins can't edit or delete anyone else's runs.</p>
        </section>
        <PrimaryButton onClick={onClose}>Done</PrimaryButton>
      </div>
    </Sheet>
  );
}
