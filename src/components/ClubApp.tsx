"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { type ISODate, fmtLong } from "@/lib/dates";
import { battlesForWeek, type Battle } from "@/lib/battles";
import { home } from "@/lib/view";
import type { ClubData, Run } from "@/lib/types";
import { BackendError, type ClubBackend } from "@/lib/backend/types";
import { HomeView } from "./Home";
import { BattleDetail, BattlesView } from "./Battles";
import { EnergySheet, RunFormSheet } from "./LogRun";
import { AdminSheet, MeView, RunnerSheet, RunsView } from "./Profile";
import { Notice, Skeleton } from "./ui";
import { KickAssCelebration } from "./KickAss";
import { StravaPage } from "./StravaPage";
import { AddPhotoButton, usePhotos } from "./CameraRoll";
import { CrewView } from "./Crew";
import { TripMilestone } from "./TripMilestone";
import { Welcome } from "./Welcome";

type Tab = "home" | "battles" | "crew" | "strava" | "runs" | "me";

function LoadingScreen() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true" aria-label="Loading club data">
      <Skeleton className="h-10 w-2/3" />
      <div className="flex flex-col gap-3"><Skeleton className="h-3 w-24" /><Skeleton className="h-24 w-1/2" /><Skeleton className="h-1 w-full" /></div>
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-52 w-full" />
      <div className="grid grid-cols-2 gap-5"><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
    </div>
  );
}

const TABS: { id: Tab; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "crew", label: "Crew" },
  { id: "strava", label: "Strava" },
  { id: "runs", label: "My runs" },
  { id: "me", label: "Me" },
];

export function ClubApp({ backend, banner }: { backend: ClubBackend; banner?: ReactNode }) {
  const [raw, setRaw] = useState<ClubData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [online, setOnline] = useState(true);
  const [tab, setTab] = useState<Tab>("home");
  const [logOpen, setLogOpen] = useState(false);
  const [logKey, setLogKey] = useState(0);
  const [editing, setEditing] = useState<Run | null>(null);
  const [energyRun, setEnergyRun] = useState<Run | null>(null);
  const [battleKey, setBattleKey] = useState<{ ws: ISODate; aId: string } | null>(null);
  const [runnerId, setRunnerId] = useState<string | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [kick, setKick] = useState<{ run: Run; color: string } | null>(null);
  const celebrated = useRef<Set<string>>(new Set());
  const firstSeen = useRef<string | null | undefined>(undefined);
  const today = backend.today();
  const photos = usePhotos(backend, state === "ready");

  const refresh = useCallback(async () => {
    try {
      const d = await backend.load();
      if (firstSeen.current === undefined) {
        firstSeen.current = d.prefs?.last_seen_at ?? null;
        setTimeout(() => void backend.setPrefs({ last_seen_at: new Date().toISOString() }).catch(() => {}), 4000);
      }
      setRaw(d);
      setState("ready");
      setLoadError(null);
      return d;
    } catch (e) {
      if (e instanceof BackendError && e.message === "not-a-member") {
        window.location.href = "/not-approved";
        return null;
      }
      setLoadError(e instanceof BackendError ? e.message : "Couldn't reach the club server.");
      setState((s) => (s === "ready" ? "ready" : "error"));
      return null;
    }
  }, [backend]);

  useEffect(() => {
    void refresh();
    const unsub = backend.subscribe(() => void refresh(), setLive);
    const onVis = () => document.visibilityState === "visible" && void refresh();
    const onOnline = () => { setOnline(true); void refresh(); };
    const onOffline = () => setOnline(false);
    setOnline(typeof navigator === "undefined" ? true : navigator.onLine);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      unsub();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [backend, refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Keep "since your last visit" anchored to the visit start, not the auto-update.
  const data = useMemo<ClubData | null>(() => {
    if (!raw) return null;
    const ls = firstSeen.current ?? null;
    return { ...raw, prefs: raw.prefs ? { ...raw.prefs, last_seen_at: ls } : ls ? { member_id: raw.meId, mute_trash_talk: false, last_seen_at: ls } : null };
  }, [raw]);

  const battle: Battle | null = useMemo(() => {
    if (!data || !battleKey) return null;
    return battlesForWeek(data.members, battleKey.ws, data.settings.season_start, data.runs, data.goals, today)
      .find((b) => b.a.member.id === battleKey.aId) ?? null;
  }, [data, battleKey, today]);

  // Signature color of whoever is signed in: tints the dashboard accents.
  const myColor = data?.members.find((m) => m.id === data.meId)?.color ?? "#3DFF8F";

  const openLog = () => { setEditing(null); setLogKey((k) => k + 1); setLogOpen(true); };

  async function onSaved(run: Run, isNew: boolean) {
    const before = data ? home(data, today) : null;
    setLogOpen(false);
    setEditing(null);
    const d = await refresh();
    setToast(`${isNew ? "Run saved" : "Run updated"} · ${run.distance_mi.toFixed(2)} mi · ${fmtLong(run.run_date)}`);
    if (d && before) {
      const after = home(d, today);
      const teamCrossed = after.teamProgress.kind === "set" && after.teamProgress.reached && !(before.teamProgress.kind === "set" && before.teamProgress.reached);
      const mineB = before.runners.find((r) => r.member.id === d.meId)?.progress;
      const mineA = after.runners.find((r) => r.member.id === d.meId)?.progress;
      const meCrossed = mineA?.kind === "set" && mineA.reached && !(mineB?.kind === "set" && mineB.reached);
      if (teamCrossed || meCrossed) {
        setCelebrate(true);
        setToast(`${isNew ? "Run saved" : "Run updated"} · ${teamCrossed ? `team goal reached — ${after.teamGoal} mi` : "you hit your weekly goal"}`);
        setTimeout(() => setCelebrate(false), 1800);
      }
    }
    if (isNew) {
      setTab("home");
      // Celebrate once per newly saved run (never for edits, refreshes or retried saves of the same run).
      if (!celebrated.current.has(run.id)) {
        celebrated.current.add(run.id);
        const color = (d ?? data)?.members.find((m) => m.id === run.member_id)?.color ?? "#3DFF8F";
        setKick({ run, color });
      } else {
        setEnergyRun(run);
      }
    }
  }

  return (
    <div className="relative mx-auto min-h-dvh w-full max-w-[560px]" style={{ paddingTop: "calc(20px + var(--safe-top))", ["--me" as string]: myColor }}>
      {state === "ready" && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 -z-0 h-56"
          style={{ background: `radial-gradient(120% 100% at 50% 0%, ${myColor}2e, transparent 70%)` }} />
      )}
      <main className="relative px-5" style={{ paddingBottom: "calc(170px + var(--safe-bottom))" }}>
        {banner}
        {!online && <div className="mb-4"><Notice tone="error">You're offline. Totals may be out of date; saving needs a connection.</Notice></div>}
        {state === "ready" && loadError && (
          <div className="mb-4"><Notice tone="error" action={<button className="min-h-11 text-fg underline" onClick={() => void refresh()}>Retry</button>}>Couldn't refresh: {loadError}</Notice></div>
        )}
        {state === "loading" && <LoadingScreen />}
        {state === "error" && (
          <div className="flex flex-col gap-4 pt-10">
            <div className="num text-[28px] font-semibold">STAY IN MOTION</div>
            <Notice tone="error" action={<button className="min-h-11 text-fg underline" onClick={() => { setState("loading"); void refresh(); }}>Retry</button>}>
              {loadError ?? "Something went wrong loading the club."}
            </Notice>
          </div>
        )}
        {state === "ready" && data && (
          <>
            {tab === "home" && (
              <HomeView data={data} today={today} now={backend.now()} live={live} celebrate={celebrate}
                nav={{ openBattle: (b) => setBattleKey({ ws: b.weekStart, aId: b.a.member.id }), openRunner: setRunnerId, openLog, goMe: () => setTab("me") }} />
            )}
            {tab === "home" && (
              <button onClick={() => { setTab("battles"); window.scrollTo({ top: 0 }); }} className="mt-6 flex min-h-12 w-full items-center justify-between rounded-[14px] border border-line-2 px-4 text-[14px] font-semibold">
                All of this week&apos;s battles <span aria-hidden="true">→</span>
              </button>
            )}
            {tab === "battles" && (
              <button onClick={() => setTab("home")} className="mb-3 min-h-11 text-[13px] text-muted">← Home</button>
            )}
            {tab === "battles" && <BattlesView data={data} today={today} onOpen={(b) => setBattleKey({ ws: b.weekStart, aId: b.a.member.id })} />}
            {tab === "crew" && <CrewView data={data} today={today} backend={backend} photos={photos.photos} photoError={photos.error} reloadPhotos={photos.reload} />}
            {tab === "strava" && <StravaPage data={data} today={today} backend={backend} refresh={refresh} />}
            {tab === "runs" && (
              <RunsView data={data} today={today} backend={backend} photos={photos.photos} photoError={photos.error} reloadPhotos={photos.reload}
                onEdit={(r) => { setEditing(r); setLogKey((k) => k + 1); setLogOpen(true); }}
                onEnergy={(r) => setEnergyRun(r)} />
            )}
            {tab === "me" && <MeView data={data} today={today} backend={backend} refresh={() => void refresh()} onAdmin={() => setAdminOpen(true)}
              photos={photos.photos} photoError={photos.error} reloadPhotos={photos.reload} />}

            {logOpen && (
              <RunFormSheet key={logKey} open onClose={() => setLogOpen(false)} backend={backend} today={today} editing={editing}
                onSaved={(r, isNew) => void onSaved(r, isNew)}
                onDeleted={() => { setLogOpen(false); setEditing(null); void refresh().then(() => setToast("Run deleted")); }} />
            )}
            {energyRun && (
              <EnergySheet key={energyRun.id} open onClose={() => setEnergyRun(null)} backend={backend} data={data} run={energyRun} onSent={() => void refresh()}
                photoSlot={energyRun.member_id === data.meId ? (
                  photos.photos?.some((p) => p.run_id === energyRun.id)
                    ? <p className="text-[13px] text-sub">Photo added to the Camera Roll ✓</p>
                    : <AddPhotoButton run={energyRun} backend={backend} onSaved={() => void photos.reload()} />
                ) : undefined} />
            )}
            <BattleDetail b={battle} onClose={() => setBattleKey(null)} />
            <RunnerSheet data={data} today={today} memberId={runnerId} onClose={() => setRunnerId(null)}
              backend={backend} photos={photos.photos} photoError={photos.error} reloadPhotos={photos.reload} />
            <Welcome data={data} backend={backend} />
            {!kick && !energyRun && !logOpen && <TripMilestone data={data} />}
            {adminOpen && <AdminSheet open data={data} today={today} backend={backend} refresh={() => void refresh()} onClose={() => setAdminOpen(false)} />}
          </>
        )}
      </main>

      {kick && (
        <KickAssCelebration color={kick.color} miles={kick.run.distance_mi}
          onDone={() => { const r = kick.run; setKick(null); setEnergyRun(r); }} />
      )}

      {toast && (
        <div role="status" className="animate-rise fixed left-1/2 z-[60] w-max max-w-[92vw] -translate-x-1/2 rounded-full border border-line-2 bg-panel px-4 py-2.5 text-[13px] shadow-lg"
          style={{ top: "calc(12px + var(--safe-top))" }}>
          <span className="mr-1.5 text-go" aria-hidden="true">✓</span>{toast}
        </div>
      )}

      {state === "ready" && (
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[560px]">
          <div className="px-5 pb-3">
            <button onClick={openLog} className="h-[54px] w-full rounded-[14px] bg-go text-[16px] font-semibold text-go-ink shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
              Log Run
            </button>
          </div>
          <nav aria-label="Main" className="grid grid-cols-5 border-t border-line bg-ink/95 backdrop-blur" style={{ paddingBottom: "var(--safe-bottom)" }}>
            {TABS.map((t) => (
              <button key={t.id} onClick={() => { setTab(t.id); window.scrollTo({ top: 0 }); if (t.id === "runs" || t.id === "me" || t.id === "crew") void photos.reload(); }} aria-current={tab === t.id ? "page" : undefined}
                className={`h-14 border-t-2 text-[11.5px] ${tab === t.id ? "font-semibold text-fg" : "border-transparent text-muted"}`}
                style={tab === t.id ? { borderColor: myColor } : undefined}>
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      )}
    </div>
  );
}
