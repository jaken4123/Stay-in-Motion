"use client";
import { useEffect, useMemo, useState } from "react";
import type { ClubData } from "@/lib/types";
import type { ClubBackend } from "@/lib/backend/types";
import { REACTIONS, reactionsApi, type Reaction, type ReactionKind } from "@/lib/reactions";

/** 🔥 💪 👏 😂 under a run photo. Optimistic, with a one-shot pop on tap. */
export function ReactionBar({ runId, data, backend }: { runId: string; data: ClubData; backend: ClubBackend }) {
  const api = useMemo(() => reactionsApi(backend.mode, data.meId), [backend.mode, data.meId]);
  const [list, setList] = useState<Reaction[] | null>(null);
  const [popped, setPopped] = useState<ReactionKind | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.list(runId).then((r) => live && setList(r)).catch(() => live && setList([]));
    return () => { live = false; };
  }, [api, runId]);

  const names = (kind: ReactionKind) => (list ?? []).filter((r) => r.kind === kind)
    .map((r) => (r.member_id === data.meId ? "you" : data.members.find((m) => m.id === r.member_id)?.short_name ?? "someone"));

  async function toggle(kind: ReactionKind) {
    if (!list) return;
    const mine = list.some((r) => r.kind === kind && r.member_id === data.meId);
    const before = list;
    setErr(null);
    setList(mine ? list.filter((r) => !(r.kind === kind && r.member_id === data.meId)) : [...list, { run_id: runId, member_id: data.meId, kind }]);
    if (!mine) { setPopped(kind); setTimeout(() => setPopped((p) => (p === kind ? null : p)), 450); }
    try { await api.set(runId, kind, !mine); }
    catch (e) { setList(before); setErr(e instanceof Error ? e.message : "Couldn't save. Retry."); }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <style>{`@keyframes rx-pop{0%{transform:scale(1)}40%{transform:scale(1.45) rotate(-8deg)}100%{transform:scale(1)}}.rx-pop{animation:rx-pop 420ms cubic-bezier(.2,1.6,.4,1)}@media (prefers-reduced-motion: reduce){.rx-pop{animation:none}}`}</style>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Reactions">
        {REACTIONS.map((r) => {
          const who = names(r.kind);
          const mine = (list ?? []).some((x) => x.kind === r.kind && x.member_id === data.meId);
          return (
            <button key={r.kind} onClick={() => void toggle(r.kind)} aria-pressed={mine} disabled={!list}
              aria-label={`${r.label}${who.length ? `: ${who.join(", ")}` : ""}`}
              className={`flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-[14px] transition-colors ${mine ? "border-fg bg-fg/10" : "border-line-2"}`}>
              <span className={popped === r.kind ? "rx-pop inline-block" : "inline-block"} aria-hidden="true">{r.emoji}</span>
              {who.length > 0 && <span className="num text-[14px] font-semibold">{who.length}</span>}
            </button>
          );
        })}
      </div>
      {list && list.length > 0 && (
        <p className="text-[11px] text-muted">
          {REACTIONS.filter((r) => names(r.kind).length).map((r) => `${r.emoji} ${names(r.kind).join(", ")}`).join("  ·  ")}
        </p>
      )}
      {err && <p className="text-[12px] text-red-300" role="alert">{err}</p>}
    </div>
  );
}
