import { redirect } from "next/navigation";
import { DEMO_MODE, SUPABASE_CONFIGURED } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";
import { SetupNeeded } from "@/components/SetupNeeded";
import { LoginScene } from "@/components/LoginScene";
import { GoogleButton } from "./GoogleButton";

export const dynamic = "force-dynamic";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (DEMO_MODE) redirect("/");
  if (!SUPABASE_CONFIGURED) return <SetupNeeded />;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/");
  const { error } = await searchParams;
  return (
    <main className="relative min-h-dvh overflow-hidden bg-[#0B1030]">
      <LoginScene />
      <div
        className="relative mx-auto flex min-h-dvh max-w-[440px] flex-col justify-between px-6"
        style={{ paddingTop: "calc(56px + var(--safe-top))", paddingBottom: "calc(32px + var(--safe-bottom))" }}
      >
        <div className="flex flex-col gap-3">
          <div className="text-[11px] font-semibold uppercase tracking-[0.3em] text-[#FFD7B5]">Private running club · Est. 2026</div>
          <h1 className="poster-title text-[76px] leading-[0.82]">STAY IN<br />MOTION</h1>
          <div className="num text-[18px] font-semibold uppercase tracking-[0.2em] text-[#FFE9D6]">Four runners.<br />One mission.</div>
          <p className="sr-only">Jake, Chaz, Steve and Jordan running together on a track at sunset.</p>
        </div>
        <div className="flex flex-col gap-3">
          {error && <p role="alert" className="rounded-[10px] bg-black/50 px-3 py-2 text-[13px] text-red-200">Sign-in didn&apos;t complete. Try again.</p>}
          <GoogleButton />
          <p className="text-center text-[12px] text-[#D5DBE5]">Only the four of us can see what&apos;s inside.</p>
        </div>
      </div>
    </main>
  );
}
