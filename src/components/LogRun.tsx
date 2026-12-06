"use client";
import { useState, type ReactNode } from "react";
import { type ISODate, fmtLong, isISODate } from "@/lib/dates";
import { formatPace } from "@/lib/stats";
import { POSITIVE_WORDINGS, TRASH_WORDING, type ClubData, type Run } from "@/lib/types";
import { BackendError, type ClubBackend, type RunInput } from "@/lib/backend/types";
import { Avatar, GhostButton, Notice, PoopLabel, PrimaryButton, Sheet } from "./ui";
import { StravaImport } from "./Strava";
import type { StravaRun } from "@/lib/strava";

function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16));
}

type Fields = { miles: string; h: string; m: string; s: string; date: ISODate; notes: string };

export function validateRun(f: Fields, today: ISODate): { input?: Omit<RunInput, "client_id">; errors: Partial<Record<keyof Fields | "pace", string>> } {
  const errors: Partial<Record<keyof Fields | "pace", string>> = {};
  const miles = Number(f.miles.replace(",", "."));
  if (!f.miles.trim() || !Number.isFinite(miles) || miles <= 0) errors.miles = "Enter miles greater than 0.";
  else if (miles > 100) errors.miles = "100 miles max per run.";
  else if (!/^\d+([.,]\d{1,2})?$/.test(f.miles.trim())) errors.miles = "Use up to 2 decimals.";
  const parts = [f.h, f.m, f.s].map((x) => (x.trim() === "" ? 0 : Number(x)));
  if (parts.some((p) => !Number.isInteger(p) || p < 0)) errors.m = "Use whole numbers for time.";
  else if (parts[1] > 59 && (f.h.trim() !== "" || f.s.trim() !== "")) errors.m = "Minutes 0–59 when hours are set.";
  else if (parts[2] > 59) errors.s = "Seconds 0–59.";
  const duration = parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (!errors.m && !errors.s && duration <= 0) errors.m = "Enter how long you ran.";
  if (duration > 86400) errors.m = "24 hours max.";
  if (!isISODate(f.date)) errors.date = "Pick a date.";
  else if (f.date > today) errors.date = "Runs can't be in the future.";
  else if (f.date < "2020-01-01") errors.date = "Date too far back.";
  if (!errors.miles && !errors.m && !errors.s && duration < miles * 150) errors.pace = "That's faster than 2:30/mi — check miles and time.";
  if (f.notes.length > 500) errors.notes = "500 characters max.";
  if (Object.keys(errors).length) return { errors };
  return {
    errors,
    input: { run_date: f.date, distance_mi: Math.round(miles * 100) / 100, duration_s: duration, notes: f.notes.trim() || null },
  };
}

function fieldsFrom(run: Run | null, today: ISODate): Fields {
  if (!run) return { miles: "", h: "", m: "", s: "", date: today, notes: "" };
  const h = Math.floor(run.duration_s / 3600), m = Math.floor((run.duration_s % 3600) / 60), s = run.duration_s % 60;
  return { miles: String(run.distance_mi), h: h ? String(h) : "", m: String(m), s: s ? String(s) : "", date: run.run_date, notes: run.notes ?? "" };
}

function fromStrava(r: StravaRun, today: ISODate, notes: string): Fields {
  const h = Math.floor(r.seconds / 3600), m = Math.floor((r.seconds % 3600) / 60), sec = r.seconds % 60;
  return { miles: String(r.miles), h: h ? String(h) : "", m: String(m), s: sec ? String(sec) : "", date: r.date <= today ? r.date : today, notes: notes || r.name.slice(0, 500) };
}

const inputCls = "h-12 w-full rounded-[12px] border border-line-2 bg-ink px-3 text-[17px] text-fg outline-none focus:border-fg";

export function RunFormSheet({
  open, onClose, backend, today, editing, onSaved, onDeleted, myRuns = [], prefill,
}: {
  open: boolean;
  onClose: () => void;
  backend: ClubBackend;
  today: ISODate;
  editing: Run | null;
  onSaved: (run: Run, isNew: boolean) => void;
  onDeleted?: (id: string) => void;
  myRuns?: { run_date: string; distance_mi: number }[];
  prefill?: StravaRun;
}) {
  const [f, setF] = useState<Fields>(() => (prefill && !editing ? fromStrava(prefill, today, "") : fieldsFrom(editing, today)));
  const [clientId] = useState(uuid);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const v = validateRun(f, today);
  const show = (k: keyof typeof v.errors) => (touched ? v.errors[k] : undefined);
  const set = (k: keyof Fields) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function submit() {
    setTouched(true);
    if (!v.input || busy) return;
    setBusy(true);
    setError(null);
    try {
      const run = editing ? await backend.updateRun(editing.id, v.input) : await backend.logRun({ ...v.input, client_id: clientId });
      onSaved(run, !editing);
    } catch (e) {
      const offline = typeof navigator !== "undefined" && !navigator.onLine;
      setError(offline ? "You're offline. Your run isn't saved yet — retry when you have signal." : e instanceof BackendError ? e.message : "Couldn't save. Check your connection and retry.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing || busy) return;
    setBusy(true);
    setError(null);
    try {
      await backend.deleteRun(editing.id);
      onDeleted?.(editing.id);
    } catch (e) {
      setError(e instanceof BackendError ? e.message : "Couldn't delete. Retry.");
    } finally {
      setBusy(false);
    }
  }

  const pace = v.input ? formatPace(v.input.distance_mi, v.input.duration_s) : null;

  return (
    <Sheet open={open} onClose={onClose} title={editing ? "Edit run" : "Log run"}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate>
        {!editing && (
          <StravaImport backend={backend} myRuns={myRuns} onPick={(r) => { setF((x) => fromStrava(r, today, x.notes)); setTouched(true); }} />
        )}
        <label className="flex flex-col gap-1.5">
          <span className="label">Distance (miles)</span>
          <input className={`${inputCls} num !text-[28px]`} inputMode="decimal" autoComplete="off" placeholder="0.0"
            value={f.miles} onChange={set("miles")} aria-invalid={!!show("miles")} autoFocus={!editing} />
          {show("miles") && <span className="text-[12px] text-red-300">{show("miles")}</span>}
        </label>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="label mb-1.5">Duration</legend>
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1"><input className={inputCls} inputMode="numeric" placeholder="0" value={f.h} onChange={set("h")} aria-label="Hours" /><span className="text-[11px] text-muted">hours (optional)</span></label>
            <label className="flex flex-col gap-1"><input className={inputCls} inputMode="numeric" placeholder="00" value={f.m} onChange={set("m")} aria-label="Minutes" /><span className="text-[11px] text-muted">min</span></label>
            <label className="flex flex-col gap-1"><input className={inputCls} inputMode="numeric" placeholder="00" value={f.s} onChange={set("s")} aria-label="Seconds" /><span className="text-[11px] text-muted">sec</span></label>
          </div>
          {(show("m") || show("s")) && <span className="text-[12px] text-red-300">{show("m") ?? show("s")}</span>}
          {show("pace") && <span className="text-[12px] text-red-300">{show("pace")}</span>}
          {pace && <span className="text-[12px] text-muted">Pace {pace}</span>}
        </fieldset>
        <label className="flex flex-col gap-1.5">
          <span className="label">Date</span>
          <input type="date" className={inputCls} value={f.date} max={today} min="2020-01-01" onChange={set("date")} />
          <span className="text-[12px] text-muted">{f.date === today ? "Today" : isISODate(f.date) ? fmtLong(f.date) : ""} · club time is Central</span>
          {show("date") && <span className="text-[12px] text-red-300">{show("date")}</span>}
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="label">Notes (optional)</span>
          <textarea className={`${inputCls} h-20 py-2 text-[15px]`} maxLength={500} value={f.notes} onChange={set("notes")} />
        </label>
        {error && <Notice tone="error">{error}</Notice>}
        <PrimaryButton type="submit" busy={busy}>
          {busy ? "Saving…" : error ? "Retry save" : editing ? "Save changes" : "Save run"}
        </PrimaryButton>
        {editing && (
          confirmDelete ? (
            <div className="flex gap-2">
              <GhostButton type="button" className="flex-1" onClick={() => setConfirmDelete(false)}>Keep run</GhostButton>
              <GhostButton type="button" className="flex-1 !border-red-400 !text-red-300" onClick={() => void remove()} disabled={busy}>Delete for good</GhostButton>
            </div>
          ) : (
            <GhostButton type="button" onClick={() => setConfirmDelete(true)}>Delete run</GhostButton>
          )
        )}
      </form>
    </Sheet>
  );
}

export function EnergySheet({
  open, onClose, backend, data, run, onSent, photoSlot,
}: { open: boolean; onClose: () => void; backend: ClubBackend; data: ClubData; run: Run | null; onSent: () => void; photoSlot?: ReactNode }) {
  const others = data.members.filter((m) => m.active && m.id !== data.meId);
  const sentFor = (kind: string) => (run ? data.badges.find((b) => b.run_id === run.id && b.kind === kind) : undefined);
  const simSent = sentFor("stay_in_motion");
  const gsoSent = sentFor("get_shit_on");
  const [step, setStep] = useState<1 | 2>(simSent ? 2 : 1);
  const [to, setTo] = useState<string | null>(null);
  const [wording, setWording] = useState<string>(POSITIVE_WORDINGS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!run) return null;
  const name = (id: string) => data.members.find((m) => m.id === id)?.short_name ?? "";

  async function send() {
    if (!run || !to || busy) return;
    setBusy(true);
    setError(null);
    try {
      await backend.sendBadge(
        step === 1
          ? { run_id: run.id, kind: "stay_in_motion", wording, recipient_id: to }
          : { run_id: run.id, kind: "get_shit_on", wording: TRASH_WORDING, recipient_id: to },
      );
      onSent();
      if (step === 1) { setStep(2); setTo(null); } else onClose();
    } catch (e) {
      setError(e instanceof BackendError ? e.message : "Couldn't send. Retry.");
    } finally {
      setBusy(false);
    }
  }

  const done = step === 2 && gsoSent;

  return (
    <Sheet open={open} onClose={onClose} title="Send some energy">
      <div className="flex flex-col gap-4">
        <p className="text-[13px] text-muted">Your run is saved. Badges are optional — close anytime and finish later from My runs.</p>
        {photoSlot}
        <div className="flex gap-2 text-[12px]">
          <span className={step === 1 ? "text-fg" : "text-muted"}>1 · Stay in Motion {simSent ? `→ ${name(simSent.recipient_id)} ✓` : ""}</span>
          <span className="text-muted">/</span>
          <span className={step === 2 ? "text-fg" : "text-muted"}>2 · Get Shit On <PoopLabel /> {gsoSent ? `→ ${name(gsoSent.recipient_id)} ✓` : ""}</span>
        </div>
        {done ? (
          <Notice tone="ok">Both badges sent for this run.</Notice>
        ) : (
          <>
            {step === 1 && (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Wording">
                {POSITIVE_WORDINGS.map((w) => (
                  <button key={w} role="radio" aria-checked={wording === w} onClick={() => setWording(w)}
                    className={`min-h-11 rounded-full border px-4 text-[13px] ${wording === w ? "border-fg bg-fg text-ink" : "border-line-2 text-sub"}`}>
                    {w}
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Send to">
              {others.map((m) => (
                <button key={m.id} role="radio" aria-checked={to === m.id} onClick={() => setTo(m.id)}
                  className={`flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-[14px] border ${to === m.id ? "border-fg" : "border-line-2"}`}>
                  <Avatar m={m} size={30} />
                  <span className="text-[13px]">{m.short_name}</span>
                </button>
              ))}
            </div>
            {error && <Notice tone="error">{error}</Notice>}
            <PrimaryButton onClick={() => void send()} disabled={!to} busy={busy}>
              {busy ? "Sending…" : step === 1 ? `Send ${wording}` : "Send Get Shit On 💩"}
            </PrimaryButton>
            <GhostButton onClick={() => (step === 1 ? (setStep(2), setTo(null)) : onClose())}>
              {step === 1 ? "Skip this one" : "Skip"}
            </GhostButton>
          </>
        )}
      </div>
    </Sheet>
  );
}
