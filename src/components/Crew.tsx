"use client";
import { useState } from "react";
import { type ISODate, fmtLong, weekStart } from "@/lib/dates";
import { formatPace, lockedGoal, sumMiles } from "@/lib/stats";
import { badgeTotals } from "@/lib/view";
import type { ClubData, Member, RunPhoto } from "@/lib/types";
import type { ClubBackend } from "@/lib/backend/types";
import { Avatar, textTint } from "./ui";
import { BadgeStrip } from "./Profile";
import { ProfilePhotos, ProfileStats } from "./ProfilePhotos";

/** Honorary crew member. Doesn't run, isn't in battles or team totals — just here for the vibes. */
const CHASE: Member = {
  id: "honorary-chase", slug: "chase", display_name: "Chase Carolan", short_name: "Chase", initials: "CC",
  color: "#22C55E", rotation_slot: 99, is_admin: false, active: true,
};

function DeportedProfile() {
  const W = 340, H = 180, L = 26, B = 150;
  const weeks = Array.from({ length: 12 }, (_, i) => i);
  const x = (i: number) => L + (i * (W - L - 10)) / 11;
  return (
    <section aria-label="Chase Carolan's profile" className="flex flex-col gap-5">
      <header className="flex items-center gap-3">
        <Avatar m={CHASE} size={64} />
        <div className="min-w-0 flex-1">
          <h2 className="num text-[26px] font-semibold leading-none" style={{ color: textTint(CHASE.color) }}>{CHASE.display_name}</h2>
          <div className="mt-1 text-[12px] text-muted">Honorary member · does not run</div>
        </div>
      </header>
      <div className="grid grid-cols-3 gap-2" aria-label="Profile totals">
        {[["0", "runs"], ["0.0", "miles"], ["0", "photos"]].map(([n, l]) => (
          <div key={l} className="flex flex-col items-center">
            <span className="num text-[24px] font-semibold leading-none">{n}</span>
            <span className="text-[11px] text-muted">{l}</span>
          </div>
        ))}
      </div>
      <figure className="flex flex-col gap-1">
        <figcaption className="label">Miles · last 12 weeks</figcaption>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Chase's mileage chart: zero miles every week, crossed out and stamped DEPORTED.">
          {[0, 1, 2, 3].map((k) => (
            <g key={k}>
              <line x1={L} x2={W - 10} y1={B - k * 40} y2={B - k * 40} stroke="#1E2735" />
              <text x={L - 6} y={B - k * 40 + 3} textAnchor="end" fontSize={8} fill="#56627A">{k * 5}</text>
            </g>
          ))}
          <polyline points={weeks.map((i) => `${x(i)},${B}`).join(" ")} fill="none" stroke={CHASE.color} strokeWidth={2} opacity={0.6} />
          {weeks.map((i) => <circle key={i} cx={x(i)} cy={B} r={2.2} fill={CHASE.color} opacity={0.6} />)}
          <text x={L} y={H - 10} fontSize={8} fill="#56627A">12 weeks ago</text>
          <text x={W - 10} y={H - 10} textAnchor="end" fontSize={8} fill="#56627A">this week</text>
          <line x1={L} y1={10} x2={W - 10} y2={B + 6} stroke="#EF4444" strokeWidth={5} strokeLinecap="round" opacity={0.75} />
          <line x1={W - 10} y1={10} x2={L} y2={B + 6} stroke="#EF4444" strokeWidth={5} strokeLinecap="round" opacity={0.75} />
          <g transform={`translate(${W / 2} ${H / 2 - 8}) rotate(-12)`}>
            <rect x={-118} y={-30} width={236} height={60} rx={6} fill="#090D14" fillOpacity={0.82} stroke="#EF4444" strokeWidth={4} />
            <rect x={-111} y={-23} width={222} height={46} rx={3} fill="none" stroke="#EF4444" strokeWidth={1.5} />
            <text x={0} y={12} textAnchor="middle" fontSize={36} fontWeight={800} letterSpacing={4} fill="#EF4444"
              style={{ fontFamily: "var(--font-barlow), var(--font-sans)" }}>DEPORTED</text>
          </g>
        </svg>
      </figure>
      <div className="rounded-[12px] border border-line px-3 py-3 text-[13px]">
        <div className="flex justify-between"><span className="text-muted">Miles logged</span><span className="num text-[18px] font-semibold">0</span></div>
        <div className="flex justify-between"><span className="text-muted">Last seen running</span><span className="text-sub">never</span></div>
        <div className="flex justify-between"><span className="text-muted">Status</span><span className="font-semibold text-red-400">Removed from the trail</span></div>
      </div>
    </section>
  );
}

/** Browse the crew: tap a face, see their profile, photos and recent runs. */
export function CrewView({ data, today, backend, photos, photoError, reloadPhotos }: {
  data: ClubData; today: ISODate; backend: ClubBackend; photos: RunPhoto[] | null; photoError: string | null; reloadPhotos: () => Promise<void>;
}) {
  const members = [...data.members].filter((m) => m.active).sort((a, b) => a.rotation_slot - b.rotation_slot);
  const others = members.filter((m) => m.id !== data.meId);
  const [selected, setSelected] = useState<string>(others[0]?.id ?? data.meId);
  const row = [...members, CHASE];
  const isChase = selected === CHASE.id;
  const m = members.find((x) => x.id === selected) ?? members[0];
  if (!m) return null;
  const ws = weekStart(today);
  const t = badgeTotals(data, m.id);
  const goal = lockedGoal(data.goals, m.id, ws);
  const week = sumMiles(data.runs, ws, today, new Set([m.id]));
  const recent = data.runs.filter((r) => r.member_id === m.id)
    .sort((a, b) => (a.run_date === b.run_date ? b.created_at.localeCompare(a.created_at) : b.run_date.localeCompare(a.run_date)))
    .slice(0, 5);
  const newPhotos = (id: string) => (photos ?? []).some((p) => p.member_id === id && p.updated_at > (data.prefs?.last_seen_at ?? "9999"));

  return (
    <div className="flex flex-col gap-6">
      <h1 className="num text-[30px] font-semibold tracking-wide">THE CREW</h1>

      <div className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Crew members">
        {row.map((x) => {
          const on = isChase ? x.id === CHASE.id : x.id === m.id;
          return (
            <button key={x.id} role="tab" aria-selected={on} onClick={() => setSelected(x.id)}
              className="flex min-w-[68px] flex-col items-center gap-1.5">
              <span className="rounded-full p-[3px]" style={{ background: on ? x.color : "transparent", boxShadow: on ? `0 0 18px ${x.color}55` : undefined }}>
                <span className="block rounded-full bg-ink p-[2px]"><Avatar m={x} size={56} /></span>
              </span>
              <span className={`flex items-center gap-1 text-[12px] ${on ? "font-semibold" : "text-muted"}`} style={on ? { color: textTint(x.color) } : undefined}>
                {x.id === data.meId ? "You" : x.short_name}
                {newPhotos(x.id) && <span className="h-1.5 w-1.5 rounded-full" style={{ background: x.color }} aria-label="new photos" />}
              </span>
            </button>
          );
        })}
      </div>

      {isChase ? <DeportedProfile /> : (
      <section aria-label={`${m.display_name}'s profile`} className="flex flex-col gap-5">
        <header className="flex items-center gap-3">
          <Avatar m={m} size={64} />
          <div className="min-w-0 flex-1">
            <h2 className="num text-[26px] font-semibold leading-none" style={{ color: textTint(m.color) }}>{m.display_name}</h2>
            <div className="mt-1 text-[12px] text-muted">
              {week.toFixed(1)} mi this week · {goal == null ? "goal not set" : `goal ${goal} mi`}
            </div>
          </div>
        </header>
        <ProfileStats data={data} memberId={m.id} photos={photos} />
        <ProfilePhotos data={data} backend={backend} memberId={m.id} photos={photos} error={photoError} reload={reloadPhotos} />
        <BadgeStrip sim={t.receivedSim} gso={t.receivedGso} />
        <div className="flex flex-col">
          <div className="label mb-1">Recent runs</div>
          {recent.length === 0 && <p className="text-[13px] text-muted">No runs yet.</p>}
          {recent.map((r) => (
            <div key={r.id} className="flex items-baseline justify-between gap-3 border-b border-line/60 py-2.5 text-[13px] last:border-0">
              <span className="text-sub">{fmtLong(r.run_date)}{r.notes ? <span className="text-muted"> · {r.notes}</span> : null}</span>
              <span className="shrink-0">
                <span className="num text-[18px] font-semibold">{r.distance_mi.toFixed(2)}</span>
                <span className="text-muted"> mi · {formatPace(r.distance_mi, r.duration_s)}</span>
              </span>
            </div>
          ))}
        </div>
      </section>
      )}
    </div>
  );
}
