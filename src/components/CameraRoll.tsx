"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { fmtLong, fmtShort } from "@/lib/dates";
import { preparePhoto, type PreparedPhoto } from "@/lib/photo";
import type { ClubData, Run, RunPhoto } from "@/lib/types";
import { BackendError, type ClubBackend } from "@/lib/backend/types";
import { Avatar, GhostButton, Notice, Sheet, textTint } from "./ui";
import { ReactionBar } from "./Reactions";

const errText = (e: unknown, fallback: string) => (e instanceof BackendError || e instanceof Error ? e.message : fallback);

/** Loads the crew's photos after the dashboard (never slows Log Run down). */
export function usePhotos(backend: ClubBackend, enabled: boolean) {
  const [photos, setPhotos] = useState<RunPhoto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setPhotos(await backend.listPhotos());
      setError(null);
    } catch (e) {
      setError(errText(e, "Couldn't load photos."));
    }
  }, [backend]);
  useEffect(() => { if (enabled) void reload(); }, [enabled, reload]);
  return { photos, error, reload };
}

/** Pick → strip metadata → upload. Keeps the prepared photo so a failed upload can be retried. */
export function AddPhotoButton({ run, backend, replacing, onSaved, compact }: {
  run: Run; backend: ClubBackend; replacing?: boolean; onSaved: () => void; compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PreparedPhoto | null>(null);

  async function upload(p: PreparedPhoto) {
    setBusy(true);
    setError(null);
    try {
      await backend.saveRunPhoto(run.id, p.blob, p.width, p.height);
      setPending(null);
      onSaved();
    } catch (e) {
      setPending(p);
      setError(errText(e, "Couldn't upload. Retry."));
    } finally {
      setBusy(false);
    }
  }

  async function onPick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    let p: PreparedPhoto;
    try {
      p = await preparePhoto(file);
    } catch (e) {
      setBusy(false);
      setError(errText(e, "Couldn't open that photo."));
      return;
    } finally {
      if (input.current) input.current.value = "";
    }
    await upload(p);
  }

  const label = busy ? "Uploading…" : replacing ? "Replace photo" : compact ? "+ Photo" : "Add a photo of this run";
  return (
    <div className={compact ? "contents" : "flex flex-col gap-2"}>
      <input ref={input} type="file" accept="image/*" className="hidden" aria-label={`Choose a photo for your ${fmtLong(run.run_date)} run`}
        onChange={(e) => void onPick(e.target.files?.[0])} />
      {compact ? (
        <button onClick={() => input.current?.click()} disabled={busy} className="min-h-11 rounded-full border border-line-2 px-3 text-[12px] text-sub disabled:opacity-50">{label}</button>
      ) : (
        <GhostButton onClick={() => input.current?.click()} disabled={busy}>{label}</GhostButton>
      )}
      {error && (
        <div className={compact ? "basis-full" : undefined}>
          <Notice tone="error" action={pending ? <button className="min-h-11 underline" onClick={() => void upload(pending)}>Retry</button> : undefined}>{error}</Notice>
        </div>
      )}
    </div>
  );
}

export function PhotoGrid({ photos, data, onOpen }: { photos: RunPhoto[]; data: ClubData; onOpen: (p: RunPhoto) => void }) {
  const member = (id: string) => data.members.find((m) => m.id === id);
  return (
    <ul className="grid grid-cols-3 gap-1.5" aria-label="Run photos, newest run first">
      {photos.map((p) => {
        const m = member(p.member_id);
        return (
          <li key={p.run_id}>
            <button onClick={() => onOpen(p)} className="relative block aspect-square w-full overflow-hidden rounded-[8px] bg-panel"
              aria-label={`${m?.short_name ?? "Runner"}'s run on ${fmtLong(p.run_date)}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="" loading="lazy" className="h-full w-full object-cover" />
              <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/75 to-transparent px-1.5 pb-1 pt-4 text-[10px] font-medium text-white">
                <span>{fmtShort(p.run_date)}</span>
                {m && <span className="h-2 w-2 rounded-full" style={{ background: m.color }} aria-hidden="true" />}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function PhotoSheet({ photo, data, backend, onClose, onChanged }: {
  photo: RunPhoto; data: ClubData; backend: ClubBackend; onClose: () => void; onChanged: () => void;
}) {
  const m = data.members.find((x) => x.id === photo.member_id);
  const run = data.runs.find((r) => r.id === photo.run_id);
  const mine = photo.member_id === data.meId;
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await backend.deleteRunPhoto(photo.run_id);
      onChanged();
      onClose();
    } catch (e) {
      setError(errText(e, "Couldn't delete. Retry."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open onClose={onClose} title="Run photo">
      <div className="flex flex-col gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo.url} alt={`${m?.short_name ?? "Runner"}'s run on ${fmtLong(photo.run_date)}`}
          className="max-h-[56dvh] w-full rounded-[12px] object-contain" style={{ aspectRatio: `${photo.width} / ${photo.height}` }} />
        <div className="flex items-center gap-2 text-[13px]">
          {m && <Avatar m={m} size={24} />}
          <span style={{ color: m ? textTint(m.color) : undefined }}>{m?.short_name ?? "A former member"}</span>
          <span className="text-muted">· {fmtLong(photo.run_date)}{run ? ` · ${run.distance_mi.toFixed(2)} mi` : ""}</span>
        </div>
        <ReactionBar runId={photo.run_id} data={data} backend={backend} />
        {mine && run && (
          <>
            <AddPhotoButton run={run} backend={backend} replacing onSaved={() => { onChanged(); onClose(); }} />
            {confirm ? (
              <div className="flex gap-2">
                <GhostButton className="flex-1" onClick={() => setConfirm(false)}>Keep it</GhostButton>
                <GhostButton className="flex-1 !border-red-400 !text-red-300" disabled={busy} onClick={() => void remove()}>Delete for good</GhostButton>
              </div>
            ) : (
              <GhostButton onClick={() => setConfirm(true)}>Delete photo</GhostButton>
            )}
          </>
        )}
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Sheet>
  );
}

export function CameraRollView({ data, backend, photos, error, reload }: {
  data: ClubData; backend: ClubBackend; photos: RunPhoto[] | null; error: string | null; reload: () => Promise<void>;
}) {
  const [open, setOpen] = useState<RunPhoto | null>(null);
  return (
    <section aria-label="Camera Roll" className="flex flex-col gap-3">
      <p className="text-[12px] text-muted">Only the crew can see these. Location data is removed from every photo before it leaves your phone.</p>
      {error && <Notice tone="error" action={<button className="min-h-11 underline" onClick={() => void reload()}>Retry</button>}>{error}</Notice>}
      {photos && photos.length === 0 && (
        <p className="text-[14px] text-muted">No photos yet. Add one after your next run, or from any run in My runs.</p>
      )}
      {photos && photos.length > 0 && <PhotoGrid photos={photos} data={data} onOpen={setOpen} />}
      {open && <PhotoSheet photo={open} data={data} backend={backend} onClose={() => setOpen(null)} onChanged={() => void reload()} />}
    </section>
  );
}
