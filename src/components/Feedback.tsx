"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fmtShort } from "@/lib/dates";
import { BackendError, type ClubBackend } from "@/lib/backend/types";
import { feedbackApi, KIND_LABEL, STATUS_LABEL, type Feedback, type FeedbackKind, type FeedbackStatus } from "@/lib/feedback";
import type { ClubData } from "@/lib/types";
import { Avatar, GhostButton, Notice, PrimaryButton, Sheet } from "./ui";

const STATUS_STYLE: Record<FeedbackStatus, string> = {
  new: "border-line-2 text-muted",
  planned: "border-sky-400/60 text-sky-300",
  done: "border-emerald-400/60 text-emerald-300",
  declined: "border-line-2 text-muted",
};

export function FeedbackButton({ data, backend }: { data: ClubData; backend: ClubBackend }) {
  const [open, setOpen] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const isAdmin = !!data.members.find((m) => m.id === data.meId)?.is_admin;
  const api = useMemo(() => feedbackApi(backend.mode, data.meId), [backend.mode, data.meId]);
  // Admin only: how many crew requests haven't been answered yet.
  const count = useCallback(() => {
    if (!isAdmin) return;
    api.list().then((l) => setWaiting(l.filter((f) => f.member_id !== data.meId && f.status === "new").length)).catch(() => {});
  }, [api, isAdmin, data.meId]);
  useEffect(() => { count(); }, [count]);
  return (
    <>
      <button onClick={() => setOpen(true)} className="relative min-h-11 rounded-full border border-line-2 px-4 text-[13px] text-sub"
        aria-label={waiting ? `Feedback, ${waiting} new` : "Feedback"}>
        Feedback
        {waiting > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white" aria-hidden="true">{waiting}</span>
        )}
      </button>
      {open && <FeedbackSheet data={data} backend={backend} onClose={() => { setOpen(false); count(); }} />}
    </>
  );
}

function FeedbackSheet({ data, backend, onClose }: { data: ClubData; backend: ClubBackend; onClose: () => void }) {
  const api = useMemo(() => feedbackApi(backend.mode, data.meId), [backend.mode, data.meId]);
  const isAdmin = !!data.members.find((m) => m.id === data.meId)?.is_admin;
  const [items, setItems] = useState<Feedback[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [kind, setKind] = useState<FeedbackKind>("idea");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const reload = useCallback(async () => {
    try { setItems(await api.list()); setLoadErr(null); }
    catch (e) { setLoadErr(e instanceof BackendError ? e.message : "Couldn't load requests."); }
  }, [api]);
  useEffect(() => { void reload(); }, [reload]);

  async function send() {
    if (!body.trim() || busy) return;
    setBusy(true); setMsg(null);
    try {
      await api.send(kind, body.trim());
      setBody("");
      await reload();
      setMsg({ tone: "ok", text: isAdmin ? "Added to the list." : "Sent to Jake. You'll see its status here." });
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof BackendError ? e.message : "Couldn't send. Retry." });
    } finally {
      setBusy(false);
    }
  }

  const mine = (items ?? []).filter((f) => f.member_id === data.meId);
  const others = (items ?? []).filter((f) => f.member_id !== data.meId);
  return (
    <Sheet open onClose={onClose} title="Feedback">
      <div className="flex flex-col gap-4">
        <p className="text-[13px] text-muted">Ask for a feature, report something broken, or anything else. Only you and the club admin can see what you send.</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Type">
          {(Object.keys(KIND_LABEL) as FeedbackKind[]).map((k) => (
            <button key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
              className={`min-h-11 rounded-full border px-4 text-[13px] ${kind === k ? "border-fg bg-fg text-ink" : "border-line-2 text-sub"}`}>
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <textarea aria-label="Your request" maxLength={500} value={body} onChange={(e) => setBody(e.target.value)}
          placeholder={kind === "bug" ? "What happened, and where?" : "What would make the app better?"}
          className="h-28 w-full rounded-[12px] border border-line-2 bg-ink px-3 py-2 text-[16px] outline-none focus:border-fg" />
        <div className="text-right text-[11px] text-muted">{body.length}/500</div>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <PrimaryButton onClick={() => void send()} disabled={!body.trim()} busy={busy}>{busy ? "Sending…" : "Send"}</PrimaryButton>

        {loadErr && <Notice tone="error" action={<button className="min-h-11 underline" onClick={() => void reload()}>Retry</button>}>{loadErr}</Notice>}
        {isAdmin && others.length > 0 && (
          <section aria-label="Crew requests" className="flex flex-col gap-2 border-t border-line pt-4">
            <div className="label">From the crew</div>
            {others.map((f) => <FeedbackRow key={f.id} f={f} data={data} admin api={api} onChanged={reload} />)}
          </section>
        )}
        {mine.length > 0 && (
          <section aria-label="Your requests" className="flex flex-col gap-2 border-t border-line pt-4">
            <div className="label">{isAdmin ? "Yours" : "Your requests"}</div>
            {mine.map((f) => <FeedbackRow key={f.id} f={f} data={data} admin={isAdmin} api={api} onChanged={reload} />)}
          </section>
        )}
      </div>
    </Sheet>
  );
}

function FeedbackRow({ f, data, admin, api, onChanged }: { f: Feedback; data: ClubData; admin: boolean; api: ReturnType<typeof feedbackApi>; onChanged: () => Promise<void> }) {
  const m = data.members.find((x) => x.id === f.member_id);
  const [note, setNote] = useState(f.admin_note ?? "");
  const [err, setErr] = useState<string | null>(null);
  const mineToWithdraw = f.member_id === data.meId && f.status === "new";
  async function act(fn: () => Promise<void>) {
    setErr(null);
    try { await fn(); await onChanged(); } catch (e) { setErr(e instanceof BackendError ? e.message : "Couldn't update. Retry."); }
  }
  return (
    <div className="flex flex-col gap-2 rounded-[12px] border border-line p-3">
      <div className="flex items-center justify-between gap-2 text-[12px] text-muted">
        <span className="flex items-center gap-2">
          {m && f.member_id !== data.meId && <Avatar m={m} size={20} />}
          {f.member_id !== data.meId && <span>{m?.short_name ?? "A former member"} ·</span>}
          <span>{KIND_LABEL[f.kind]} · {fmtShort(f.created_at.slice(0, 10))}</span>
        </span>
        <span className={`rounded-full border px-2 py-0.5 text-[11px] ${STATUS_STYLE[f.status]}`}>{STATUS_LABEL[f.status]}</span>
      </div>
      <p className="whitespace-pre-wrap text-[14px] text-fg">{f.body}</p>
      {f.admin_note && !admin && <p className="text-[13px] text-sub">Jake: {f.admin_note}</p>}
      {admin && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Status for: ${f.body.slice(0, 40)}`}>
            {(Object.keys(STATUS_LABEL) as FeedbackStatus[]).map((s) => (
              <button key={s} role="radio" aria-checked={f.status === s} onClick={() => void act(() => api.setStatus(f.id, s, note.trim() || null))}
                className={`min-h-9 rounded-full border px-3 text-[12px] ${f.status === s ? "border-fg bg-fg text-ink" : "border-line-2 text-sub"}`}>
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input aria-label="Note to the runner" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note back"
              className="h-11 min-w-0 flex-1 rounded-[10px] border border-line-2 bg-ink px-3 text-[14px] outline-none focus:border-fg" />
            <GhostButton onClick={() => void act(() => api.setStatus(f.id, f.status, note.trim() || null))}>Save note</GhostButton>
          </div>
        </div>
      )}
      {(mineToWithdraw || admin) && (
        <button className="min-h-11 self-start text-[12px] text-muted underline" onClick={() => void act(() => api.remove(f.id))}>
          {admin && f.member_id !== data.meId ? "Clear" : "Withdraw"}
        </button>
      )}
      {err && <Notice tone="error">{err}</Notice>}
    </div>
  );
}
