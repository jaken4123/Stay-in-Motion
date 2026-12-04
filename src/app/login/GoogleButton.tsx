"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

export function GoogleButton() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setErr(null);
    const { error } = await supabaseBrowser().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback`, queryParams: { prompt: "select_account" } },
    });
    if (error) {
      setErr(error.message);
      setBusy(false);
    }
  }
  return (
    <>
      <button onClick={() => void go()} disabled={busy}
        className="h-[54px] w-full rounded-[14px] bg-fg text-[16px] font-semibold text-ink disabled:opacity-60">
        {busy ? "Opening Google…" : "Continue with Google"}
      </button>
      {err && <p role="alert" className="text-[13px] text-red-300">{err}</p>}
    </>
  );
}
