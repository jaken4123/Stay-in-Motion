import { redirect } from "next/navigation";
import { DEMO_MODE, SUPABASE_CONFIGURED } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";
import { SetupNeeded } from "@/components/SetupNeeded";
import { LoginArt } from "@/components/LoginArt";
import { GoogleButton } from "./GoogleButton";

export const dynamic = "force-dynamic";

const CREW = [
  { initials: "JN", name: "Jake", color: "#B389FF" },
  { initials: "CN", name: "Chaz", color: "#4D9EFF" },
  { initials: "SE", name: "Stephen", color: "#FF5267" },
  { initials: "JS", name: "Jordan", color: "#FF963D" },
];

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (DEMO_MODE) redirect("/");
  if (!SUPABASE_CONFIGURED) return <SetupNeeded />;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/");
  const { error } = await searchParams;
  return (
    <main className="relative min-h-dvh overflow-hidden">
      <LoginArt />
      <div
        className="relative mx-auto flex min-h-dvh max-w-[440px] flex-col justify-between px-6"
        style={{ paddingTop: "calc(72px + var(--safe-top))", paddingBottom: "calc(36px + var(--safe-bottom))" }}
      >
        <div className="flex flex-col gap-5">
          <div className="label !text-[#C7CFDB]">Private running club · Est. 2026</div>
          <h1 className="wordmark text-[64px] leading-[0.88]">STAY IN<br />MOTION</h1>
          <div className="num text-[19px] font-semibold tracking-[0.14em] text-sub">FOUR RUNNERS.<br />ONE MISSION.</div>
          <div className="mt-2 flex gap-2" aria-label="The crew: Jake, Chaz, Stephen and Jordan">
            {CREW.map((c) => (
              <div key={c.initials} className="flex flex-col items-center gap-1">
                <span
                  className="num flex h-12 w-12 items-center justify-center rounded-[12px] text-[17px] font-bold"
                  style={{ color: c.color, border: `1.5px solid ${c.color}`, background: `${c.color}1A`, boxShadow: `0 0 18px ${c.color}33` }}
                >
                  {c.initials}
                </span>
                <span className="text-[11px] text-muted">{c.name}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-4">
          {error && <p role="alert" className="text-[13px] text-red-300">Sign-in didn&apos;t complete. Try again.</p>}
          <GoogleButton />
          <p className="text-center text-[12px] text-[#AEB6C3]">Only the four approved Google accounts can see anything inside.</p>
        </div>
      </div>
    </main>
  );
}
