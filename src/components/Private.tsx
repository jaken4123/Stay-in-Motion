"use client";
import { useCallback, useEffect, useState } from "react";
import type { ISODate } from "@/lib/dates";
import { fmtLong, fmtShort } from "@/lib/dates";
import type { ClubData, GratitudeEntry, PoopEntry, PrivateData, VentNote, WeightUnit } from "@/lib/types";
import { BackendError, type ClubBackend } from "@/lib/backend/types";
import { Avatar, GhostButton, Notice, PrimaryButton, Sheet, textTint } from "./ui";

const fieldCls = "h-12 w-full rounded-[12px] border border-line-2 bg-ink px-3 text-[16px] text-fg outline-none focus:border-fg";
const errText = (e: unknown, fallback: string) => (e instanceof BackendError ? e.message : fallback);

/** Loads the owner's private data on demand; never part of the dashboard load. */
export function usePrivate(backend: ClubBackend) {
  const [data, setData] = useState<PrivateData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setData(await backend.loadPrivate());
      setError(null);
    } catch (e) {
      setError(errText(e, "Couldn't load. Check your connection."));
    }
  }, [backend]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, reload };
}

// ───────────────────────────── Gratitude ─────────────────────────────

export function GratitudeView({ club, backend, today }: { club: ClubData; backend: ClubBackend; today: ISODate }) {
  const { data, error, reload } = usePrivate(backend);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [editing, setEditing] = useState<GratitudeEntry | null>(null);
  const [sharing, setSharing] = useState<GratitudeEntry | null>(null);
  const canSave = !!(a.trim() || b.trim());

  async function save() {
    if (!canSave || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await backend.saveGratitude({ entry_date: today, item1: a.trim(), item2: b.trim() });
      await reload();
      setA(""); setB("");
      setMsg({ tone: "ok", text: "Saved. Only you can see it." });
    } catch (e) {
      setMsg({ tone: "error", text: errText(e, "Couldn't save. Your words are still here — retry.") });
    } finally {
      setBusy(false);
    }
  }

  const mine = [...(data?.gratitude ?? [])].sort((x, y) => (x.entry_date < y.entry_date ? 1 : x.entry_date > y.entry_date ? -1 : y.created_at.localeCompare(x.created_at)));
  const sharedIds = new Map((data?.shares ?? []).filter((s) => s.member_id === club.meId).map((s) => [s.entry_id, s]));
  const crew = (data?.shares ?? []).filter((s) => s.member_id !== club.meId).sort((x, y) => y.shared_at.localeCompare(x.shared_at)).slice(0, 20);
  const member = (id: string) => club.members.find((m) => m.id === id);

  return (
    <div className="flex flex-col gap-7">
      <header className="flex flex-col gap-1">
        <div className="label">Gratitude</div>
        <h1 className="text-[22px] font-medium leading-snug text-fg">What are two things you&apos;re grateful for today?</h1>
        <p className="text-[12px] text-muted">Private by default. Fill in one or both.</p>
      </header>

      <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <input aria-label="First thing you're grateful for" className={fieldCls} maxLength={140} value={a} onChange={(e) => setA(e.target.value)} placeholder="1." />
        <input aria-label="Second thing you're grateful for" className={fieldCls} maxLength={140} value={b} onChange={(e) => setB(e.target.value)} placeholder="2." />
        <GhostButton type="submit" disabled={!canSave || busy} className="mt-1">{busy ? "Saving…" : "Save"}</GhostButton>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      </form>

      {error && <Notice tone="error" action={<button className="min-h-11 underline" onClick={() => void reload()}>Retry</button>}>{error}</Notice>}

      <section aria-label="Your gratitude history" className="flex flex-col gap-1 border-t border-line pt-5">
        <div className="label mb-1">Your entries</div>
        {data && mine.length === 0 && <p className="text-[13px] text-muted">Nothing yet. Your entries show up here by date.</p>}
        {mine.map((g) => {
          const s = sharedIds.get(g.id);
          return (
            <div key={g.id} className="flex flex-col gap-1 border-b border-line py-3">
              <div className="flex items-center justify-between text-[12px] text-muted">
                <span>{fmtLong(g.entry_date)}</span>
                {s && <span className="text-sub">Shared with the crew</span>}
              </div>
              {g.item1 && <p className="text-[15px] text-sub">{g.item1}</p>}
              {g.item2 && <p className="text-[15px] text-sub">{g.item2}</p>}
              <div className="flex gap-4 text-[13px] text-muted">
                <button className="min-h-11" onClick={() => setEditing(g)}>Edit</button>
                {s ? (
                  <button className="min-h-11" onClick={() => void backend.unshareGratitude(g.id).then(reload)}>Unshare</button>
                ) : (
                  <button className="min-h-11" onClick={() => setSharing(g)}>Share with the Crew</button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {crew.length > 0 && (
        <section aria-label="Shared by the crew" className="flex flex-col gap-3 border-t border-line pt-5">
          <div className="label">From the crew</div>
          {crew.map((s) => {
            const m = member(s.member_id);
            return (
              <div key={s.entry_id} className="flex gap-3">
                {m && <Avatar m={m} size={24} />}
                <div className="flex flex-col gap-0.5">
                  <span className="text-[12px]" style={{ color: m ? textTint(m.color) : undefined }}>{m?.short_name ?? "A former member"} · {fmtShort(s.entry_date)}</span>
                  {s.text1 && <p className="text-[14px] text-sub">{s.text1}</p>}
                  {s.text2 && <p className="text-[14px] text-sub">{s.text2}</p>}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {editing && <GratitudeEditSheet entry={editing} backend={backend} onClose={() => setEditing(null)} onDone={() => { setEditing(null); void reload(); }} />}
      {sharing && <ShareSheet entry={sharing} backend={backend} onClose={() => setSharing(null)} onDone={() => { setSharing(null); void reload(); }} />}
    </div>
  );
}

function GratitudeEditSheet({ entry, backend, onClose, onDone }: { entry: GratitudeEntry; backend: ClubBackend; onClose: () => void; onDone: () => void }) {
  const [a, setA] = useState(entry.item1);
  const [b, setB] = useState(entry.item2);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); onDone(); } catch (e) { setError(errText(e, "Couldn't save. Retry.")); } finally { setBusy(false); }
  }
  return (
    <Sheet open onClose={onClose} title="Edit entry">
      <div className="flex flex-col gap-3">
        <div className="text-[12px] text-muted">{fmtLong(entry.entry_date)}</div>
        <input aria-label="First thing" className={fieldCls} maxLength={140} value={a} onChange={(e) => setA(e.target.value)} />
        <input aria-label="Second thing" className={fieldCls} maxLength={140} value={b} onChange={(e) => setB(e.target.value)} />
        {error && <Notice tone="error">{error}</Notice>}
        <PrimaryButton disabled={!(a.trim() || b.trim())} busy={busy}
          onClick={() => void run(() => backend.saveGratitude({ entry_date: entry.entry_date, item1: a.trim(), item2: b.trim() }, entry.id))}>
          Save changes
        </PrimaryButton>
        {confirmDelete ? (
          <div className="flex gap-2">
            <GhostButton className="flex-1" onClick={() => setConfirmDelete(false)}>Keep it</GhostButton>
            <GhostButton className="flex-1 !border-red-400 !text-red-300" disabled={busy} onClick={() => void run(() => backend.deleteGratitude(entry.id))}>Delete for good</GhostButton>
          </div>
        ) : (
          <GhostButton onClick={() => setConfirmDelete(true)}>Delete entry</GhostButton>
        )}
      </div>
    </Sheet>
  );
}

function ShareSheet({ entry, backend, onClose, onDone }: { entry: GratitudeEntry; backend: ClubBackend; onClose: () => void; onDone: () => void }) {
  const [s1, setS1] = useState(!!entry.item1);
  const [s2, setS2] = useState(!!entry.item2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = [s1 && entry.item1, s2 && entry.item2].filter(Boolean) as string[];
  return (
    <Sheet open onClose={onClose} title="Share with the Crew">
      <div className="flex flex-col gap-4">
        <p className="text-[13px] text-muted">Pick what to share. Only the checked lines leave your private list. You can unshare anytime.</p>
        {entry.item1 && (
          <label className="flex min-h-11 items-center gap-3 text-[14px]">
            <input type="checkbox" checked={s1} onChange={(e) => setS1(e.target.checked)} className="h-5 w-5 accent-[#F8FAFC]" /> {entry.item1}
          </label>
        )}
        {entry.item2 && (
          <label className="flex min-h-11 items-center gap-3 text-[14px]">
            <input type="checkbox" checked={s2} onChange={(e) => setS2(e.target.checked)} className="h-5 w-5 accent-[#F8FAFC]" /> {entry.item2}
          </label>
        )}
        <div className="rounded-[12px] border border-line p-3" aria-label="Preview">
          <div className="label mb-1">The crew will see</div>
          {preview.length ? preview.map((t) => <p key={t} className="text-[14px] text-sub">{t}</p>) : <p className="text-[13px] text-muted">Nothing selected.</p>}
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <PrimaryButton disabled={!preview.length} busy={busy} onClick={() => {
          setBusy(true); setError(null);
          backend.shareGratitude(entry.id, s1, s2).then(onDone, (e) => { setError(errText(e, "Couldn't share. Retry.")); setBusy(false); });
        }}>Share</PrimaryButton>
        <GhostButton onClick={onClose}>Cancel</GhostButton>
      </div>
    </Sheet>
  );
}

// ───────────────────────────── Private tools (Me tab) ─────────────────────────────

export function PrivateTools({ club, backend, refresh }: { club: ClubData; backend: ClubBackend; refresh: () => void }) {
  const prefs = club.prefs;
  // Optimistic toggles: flip at once, undo if the save fails.
  const [local, setLocal] = useState<{ poop?: boolean; vent?: boolean; name?: string | null }>({});
  const poopOn = local.poop ?? !!prefs?.poop_log_enabled;
  const ventOn = local.vent ?? !!prefs?.vent_room_enabled;
  const ventName = local.name !== undefined ? local.name : prefs?.vent_room_name ?? null;
  const { data, error, reload } = usePrivate(backend);
  const [toggleErr, setToggleErr] = useState<string | null>(null);

  async function setPref(patch: Parameters<ClubBackend["setPrefs"]>[0]) {
    setToggleErr(null);
    const optimistic = {
      ...("poop_log_enabled" in patch ? { poop: patch.poop_log_enabled } : {}),
      ...("vent_room_enabled" in patch ? { vent: patch.vent_room_enabled } : {}),
      ...("vent_room_name" in patch ? { name: patch.vent_room_name ?? null } : {}),
    };
    setLocal((l) => ({ ...l, ...optimistic }));
    try {
      await backend.setPrefs(patch);
      refresh();
    } catch (e) {
      setLocal((l) => {
        const next = { ...l };
        for (const k of Object.keys(optimistic)) delete next[k as keyof typeof next];
        return next;
      });
      setToggleErr(errText(e, "Couldn't save the setting. Retry."));
    }
  }

  return (
    <>
      <section aria-label="Private tools" className="flex flex-col gap-2 border-t border-line pt-5">
        <div className="label">Private tools</div>
        <p className="text-[12px] text-muted">Only you can see these, or whether they&apos;re on. Turning one off hides it and keeps your history.</p>
        <label className="flex min-h-11 items-center justify-between text-[14px]">
          Poop Log
          <input type="checkbox" checked={poopOn} onChange={() => void setPref({ poop_log_enabled: !poopOn })} className="h-5 w-5 accent-[#3DFF8F]" />
        </label>
        <label className="flex min-h-11 items-center justify-between text-[14px]">
          Vent Room
          <input type="checkbox" checked={ventOn} onChange={() => void setPref({ vent_room_enabled: !ventOn })} className="h-5 w-5 accent-[#3DFF8F]" />
        </label>
        {toggleErr && <Notice tone="error">{toggleErr}</Notice>}
      </section>
      {error && (poopOn || ventOn) && <Notice tone="error" action={<button className="min-h-11 underline" onClick={() => void reload()}>Retry</button>}>{error}</Notice>}
      {poopOn && data && <PoopLog backend={backend} entries={data.poops} now={backend.now()} reload={reload} />}
      {ventOn && data && <VentRoom backend={backend} notes={data.vents} name={ventName} onRename={(n) => setPref({ vent_room_name: n })} reload={reload} />}
    </>
  );
}

// ───────────────────────────── Poop Log ─────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localInput = (d: Date) => `${localDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
function weekStartLocal(d: Date) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // back to Monday
  return x;
}

export function poopTotals(entries: PoopEntry[], now: Date) {
  const today = localDay(now);
  const ws = weekStartLocal(now).getTime();
  let t = 0, w = 0;
  for (const e of entries) {
    const d = new Date(e.logged_at);
    if (localDay(d) === today) t++;
    if (d.getTime() >= ws && d.getTime() <= now.getTime() + 86_400_000) w++;
  }
  return { today: t, week: w, all: entries.length };
}

function PoopLog({ backend, entries, now, reload }: { backend: ClubBackend; entries: PoopEntry[]; now: Date; reload: () => Promise<void> }) {
  const [form, setForm] = useState<PoopEntry | "new" | null>(null);
  const tot = poopTotals(entries, now);
  const rows = [...entries].sort((a, b) => b.logged_at.localeCompare(a.logged_at));
  return (
    <section aria-label="Poop Log" className="flex flex-col gap-3 rounded-[16px] border border-line-2 p-4">
      <div className="flex items-center justify-between">
        <div className="label">Poop Log</div>
        <span className="text-[11px] text-muted">Private</span>
      </div>
      <div className="grid grid-cols-3 overflow-hidden rounded-[10px] border border-line text-center" role="table" aria-label="Poop totals">
        {([["Today", tot.today], ["This week", tot.week], ["All time", tot.all]] as const).map(([l, n], i) => (
          <div key={l} role="cell" className={`py-2 ${i ? "border-l border-line" : ""}`}>
            <div className="num text-[24px] font-semibold leading-none">{n}</div>
            <div className="text-[11px] text-muted">{l}</div>
          </div>
        ))}
      </div>
      <GhostButton onClick={() => setForm("new")}>Log a Poop</GhostButton>
      {rows.length > 0 && (
        <table className="w-full text-left text-[13px]">
          <thead className="text-[11px] uppercase tracking-wider text-muted">
            <tr><th className="py-1 font-semibold">When</th><th className="py-1 font-semibold">Place</th><th className="py-1 font-semibold">Est.</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const d = new Date(r.logged_at);
              return (
                <tr key={r.id} className="border-t border-line">
                  <td className="py-2 pr-2 text-sub">{d.toLocaleDateString(undefined, { month: "short", day: "numeric" })} {d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</td>
                  <td className="py-2 pr-2 text-sub">{r.place || "—"}</td>
                  <td className="py-2 pr-2 text-muted">{r.est_weight != null ? `${r.est_weight} ${r.weight_unit}` : "—"}</td>
                  <td className="py-2 text-right"><button className="min-h-11 text-muted underline" onClick={() => setForm(r)} aria-label={`Edit entry from ${d.toLocaleString()}`}>Edit</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {form && <PoopSheet backend={backend} entry={form === "new" ? null : form} now={now} onClose={() => setForm(null)} onDone={() => { setForm(null); void reload(); }} />}
    </section>
  );
}

function PoopSheet({ backend, entry, now, onClose, onDone }: { backend: ClubBackend; entry: PoopEntry | null; now: Date; onClose: () => void; onDone: () => void }) {
  const [when, setWhen] = useState(localInput(entry ? new Date(entry.logged_at) : now));
  const [place, setPlace] = useState(entry?.place ?? "");
  const [weight, setWeight] = useState(entry?.est_weight != null ? String(entry.est_weight) : "");
  const [unit, setUnit] = useState<WeightUnit>(entry?.weight_unit ?? "oz");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const w = weight.trim() === "" ? null : Number(weight.replace(",", "."));
  const whenDate = new Date(when);
  const invalid = Number.isNaN(whenDate.getTime()) ? "Pick a date and time." : w != null && !(w > 0 && w <= 9999) ? "Weight must be a positive number." : null;

  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); onDone(); } catch (e) { setError(errText(e, "Couldn't save. Retry.")); } finally { setBusy(false); }
  }
  return (
    <Sheet open onClose={onClose} title={entry ? "Edit entry" : "Log a Poop"}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (!invalid) void run(() => backend.savePoop({ logged_at: whenDate.toISOString(), place: place.trim(), est_weight: w, weight_unit: w == null ? null : unit }, entry?.id)); }}>
        <label className="flex flex-col gap-1"><span className="label">Date and time</span>
          <input type="datetime-local" className={fieldCls} value={when} onChange={(e) => setWhen(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1"><span className="label">Place (optional)</span>
          <input className={fieldCls} maxLength={60} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Home, Mile 4 porta-potty…" />
        </label>
        <div className="flex flex-col gap-1">
          <span className="label">Estimated weight (optional, no scale needed)</span>
          <div className="flex gap-2">
            <input aria-label="Estimated weight" inputMode="decimal" className={`${fieldCls} flex-1`} value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="—" />
            <select aria-label="Unit" className="h-12 rounded-[12px] border border-line-2 bg-ink px-3 text-[16px]" value={unit} onChange={(e) => setUnit(e.target.value as WeightUnit)}>
              <option value="oz">oz</option><option value="lb">lb</option><option value="g">g</option><option value="kg">kg</option>
            </select>
          </div>
        </div>
        {(invalid && weight) || error ? <Notice tone="error">{error ?? invalid}</Notice> : null}
        <PrimaryButton type="submit" disabled={!!invalid} busy={busy}>{entry ? "Save changes" : "Save"}</PrimaryButton>
        {entry && (confirmDelete ? (
          <div className="flex gap-2">
            <GhostButton type="button" className="flex-1" onClick={() => setConfirmDelete(false)}>Keep it</GhostButton>
            <GhostButton type="button" className="flex-1 !border-red-400 !text-red-300" disabled={busy} onClick={() => void run(() => backend.deletePoop(entry.id))}>Delete for good</GhostButton>
          </div>
        ) : (
          <GhostButton type="button" onClick={() => setConfirmDelete(true)}>Delete entry</GhostButton>
        ))}
      </form>
    </Sheet>
  );
}

// ───────────────────────────── Vent Room ─────────────────────────────

function VentRoom({ backend, notes, name, onRename, reload }: { backend: ClubBackend; notes: VentNote[]; name: string | null; onRename: (n: string | null) => Promise<void>; reload: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [crumpling, setCrumpling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(name ?? "");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const title = name || "Vent Room";

  async function savePrivately() {
    if (!text.trim() || busy) return;
    setBusy(true); setMsg(null);
    try {
      await backend.saveVent(text.trim());
      await reload();
      setText("");
      setMsg({ tone: "ok", text: "Saved privately." });
    } catch (e) {
      setMsg({ tone: "error", text: errText(e, "Couldn't save. Your note is still here — retry or let it go.") });
    } finally {
      setBusy(false);
    }
  }

  // Let It Go: crumple on screen, then discard. Nothing is sent anywhere.
  function letItGo() {
    if (!text.trim()) return;
    setMsg(null);
    setCrumpling(true);
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => { setText(""); setCrumpling(false); setMsg({ tone: "ok", text: "Gone. Not saved anywhere." }); }, reduce ? 250 : 700);
  }

  const sorted = [...notes].sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <section aria-label={title} className="flex flex-col gap-3 rounded-[16px] border border-line-2 p-4">
      <style>{`.vr-crumple{animation:vr-crumple 700ms cubic-bezier(.5,0,.75,0) forwards;transform-origin:center}@keyframes vr-crumple{30%{transform:scale(.92) rotate(-2deg);border-radius:30px}70%{transform:scale(.35) rotate(14deg);border-radius:999px;opacity:.8}100%{transform:scale(.05) rotate(40deg) translateY(40px);opacity:0}}@media (prefers-reduced-motion: reduce){.vr-crumple{animation:vr-fade 250ms linear forwards}}@keyframes vr-fade{to{opacity:0}}`}</style>
      <div className="flex items-center justify-between">
        <div className="label">{title}</div>
        <button className="min-h-11 text-[12px] text-muted underline" onClick={() => { setDraftName(name ?? ""); setRenaming((r) => !r); }}>Rename</button>
      </div>
      {renaming && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void onRename(draftName.trim() || null).then(() => setRenaming(false)); }}>
          <input aria-label="Vent room name" className={`${fieldCls} flex-1`} maxLength={30} value={draftName} onChange={(e) => setDraftName(e.target.value)} placeholder="Daniel's Drawer" />
          <GhostButton type="submit">Save</GhostButton>
        </form>
      )}
      <p className="text-[15px] text-fg">What pissed you off today?</p>
      <textarea aria-label="What pissed you off today?" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)}
        className={`${fieldCls} h-28 py-2 ${crumpling ? "vr-crumple" : ""}`} placeholder="Let it out. Only you can read this." />
      <div className="flex gap-2">
        <GhostButton className="flex-1" disabled={!text.trim() || busy || crumpling} onClick={() => void savePrivately()}>{busy ? "Saving…" : "Save Privately"}</GhostButton>
        <GhostButton className="flex-1" disabled={!text.trim() || busy || crumpling} onClick={letItGo}>Let It Go</GhostButton>
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {sorted.length > 0 && (
        <div className="flex flex-col gap-1">
          <div className="label mt-2">Saved notes</div>
          {sorted.map((n) => (
            <div key={n.id} className="flex flex-col gap-1 border-t border-line py-2">
              <span className="text-[11px] text-muted">{new Date(n.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
              <p className="whitespace-pre-wrap text-[14px] text-sub">{n.body}</p>
              {confirmId === n.id ? (
                <div className="flex gap-4 text-[13px]">
                  <button className="min-h-11 text-muted" onClick={() => setConfirmId(null)}>Keep</button>
                  <button className="min-h-11 text-red-300" onClick={() => void backend.deleteVent(n.id).then(reload)}>Delete for good</button>
                </div>
              ) : (
                <button className="min-h-11 self-start text-[13px] text-muted underline" onClick={() => setConfirmId(n.id)}>Delete</button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
