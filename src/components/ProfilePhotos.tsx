"use client";
import { useState } from "react";
import type { ClubData, RunPhoto } from "@/lib/types";
import type { ClubBackend } from "@/lib/backend/types";
import { PhotoGrid, PhotoSheet } from "./CameraRoll";
import { Notice } from "./ui";

/** Instagram-style counts row: Runs · Miles · Photos. */
export function ProfileStats({ data, memberId, photos }: { data: ClubData; memberId: string; photos: RunPhoto[] | null }) {
  const runs = data.runs.filter((r) => r.member_id === memberId);
  const miles = runs.reduce((a, r) => a + r.distance_mi, 0);
  const pics = photos?.filter((p) => p.member_id === memberId).length;
  const cell = (n: string, l: string) => (
    <div className="flex flex-col items-center">
      <span className="num text-[24px] font-semibold leading-none">{n}</span>
      <span className="text-[11px] text-muted">{l}</span>
    </div>
  );
  return (
    <div className="grid grid-cols-3 gap-2" aria-label="Profile totals">
      {cell(String(runs.length), runs.length === 1 ? "run" : "runs")}
      {cell(miles >= 100 ? miles.toFixed(0) : miles.toFixed(1), "miles")}
      {cell(pics == null ? "–" : String(pics), pics === 1 ? "photo" : "photos")}
    </div>
  );
}

/** One runner's photos, newest run first, 3 across. */
export function ProfilePhotos({ data, backend, memberId, photos, error, reload }: {
  data: ClubData; backend: ClubBackend; memberId: string; photos: RunPhoto[] | null; error: string | null; reload: () => Promise<void>;
}) {
  const [open, setOpen] = useState<RunPhoto | null>(null);
  const mine = (photos ?? []).filter((p) => p.member_id === memberId);
  const isMe = memberId === data.meId;
  return (
    <div className="flex flex-col gap-3">
      {error && <Notice tone="error" action={<button className="min-h-11 underline" onClick={() => void reload()}>Retry</button>}>{error}</Notice>}
      {photos && mine.length === 0 && (
        <div className="flex flex-col items-center gap-1 rounded-[14px] border border-dashed border-line-2 px-4 py-8 text-center">
          <span className="text-[15px] text-sub">No photos yet</span>
          <span className="text-[12px] text-muted">{isMe ? "Add one after your next run, or tap + Photo on any run in My runs." : "Their run photos will show up here."}</span>
        </div>
      )}
      {mine.length > 0 && <PhotoGrid photos={mine} data={data} onOpen={setOpen} />}
      {open && <PhotoSheet photo={open} data={data} backend={backend} onClose={() => setOpen(null)} onChanged={() => void reload()} />}
    </div>
  );
}
