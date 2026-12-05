"use client";
import { useState } from "react";
import { type ISODate, fmtLong, weekStart } from "@/lib/dates";
import { formatPace, lockedGoal, sumMiles } from "@/lib/stats";
import { badgeTotals } from "@/lib/view";
import type { ClubData, RunPhoto } from "@/lib/types";
import type { ClubBackend } from "@/lib/backend/types";
import { Avatar, textTint } from "./ui";
import { BadgeStrip } from "./Profile";
import { ProfilePhotos, ProfileStats } from "./ProfilePhotos";

/** Browse the crew: tap a face, see their profile, photos and recent runs. */
export function CrewView({ data, today, backend, photos, photoError, reloadPhotos }: {
  data: ClubData; today: ISODate; backend: ClubBackend; photos: RunPhoto[] | null; photoError: string | null; reloadPhotos: () => Promise<void>;
}) {
  const members = [...data.members].filter((m) => m.active).sort((a, b) => a.rotation_slot - b.rotation_slot);
  const others = members.filter((m) => m.id !== data.meId);
  const [selected, setSelected] = useState<string>(others[0]?.id ?? data.meId);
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
        {members.map((x) => {
          const on = x.id === m.id;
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
    </div>
  );
}
