export function SetupNeeded() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col justify-center gap-4 px-6">
      <div className="num text-[32px] font-bold tracking-[0.08em]">STAY IN MOTION</div>
      <p className="text-[14px] text-sub">
        This deployment isn&apos;t connected to the club database yet. Add NEXT_PUBLIC_SUPABASE_URL and
        NEXT_PUBLIC_SUPABASE_ANON_KEY in Vercel → Settings → Environment Variables, then redeploy.
      </p>
    </main>
  );
}
