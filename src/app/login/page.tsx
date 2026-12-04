import { redirect } from "next/navigation";
import { DEMO_MODE, SUPABASE_CONFIGURED } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";
import { SetupNeeded } from "@/components/SetupNeeded";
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
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-between px-6" style={{ paddingTop: "calc(64px + var(--safe-top))", paddingBottom: "calc(40px + var(--safe-bottom))" }}>
      <div className="flex flex-col gap-3">
        <div className="num text-[44px] font-bold leading-none tracking-[0.06em]">STAY IN<br />MOTION</div>
        <div className="label">Four runners. One mission.</div>
      </div>
      <div className="flex flex-col gap-4">
        {error && <p role="alert" className="text-[13px] text-red-300">Sign-in didn&apos;t complete. Try again.</p>}
        <GoogleButton />
        <p className="text-[12px] text-muted">Private club. Only the four approved Google accounts can see anything inside.</p>
      </div>
    </main>
  );
}
