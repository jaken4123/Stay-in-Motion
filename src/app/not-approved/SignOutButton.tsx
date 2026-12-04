"use client";
import { supabaseBrowser } from "@/lib/supabase/client";

export function SignOutButton() {
  return (
    <button
      onClick={() => void supabaseBrowser().auth.signOut().then(() => { window.location.href = "/login"; })}
      className="h-12 rounded-[12px] border border-line-2 text-[15px]"
    >
      Sign out and switch account
    </button>
  );
}
