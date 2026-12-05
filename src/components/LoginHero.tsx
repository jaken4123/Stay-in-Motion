import type { ReactNode } from "react";

/** Sleek login: crew photo bleeding into black, logo mark, wordmark, one button. */
export function LoginHero({ button, error }: { button: ReactNode; error?: boolean }) {
  return (
    <main className="relative min-h-dvh overflow-hidden bg-[#010510] text-fg">
      <div className="absolute inset-x-0 top-0 mx-auto aspect-[4/3] max-w-[560px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/crew-alpine.webp" alt="Jordan, Jake, Chaz and Steve running a mountain trail at sunrise"
          className="h-full w-full object-cover object-[48%_40%]" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(1,5,16,0.6)_0%,rgba(1,5,16,0)_24%,rgba(1,5,16,0)_58%,#010510_100%)]" />
      </div>

      <div className="relative mx-auto flex min-h-dvh max-w-[440px] flex-col px-6"
        style={{ paddingTop: "calc(18px + var(--safe-top))", paddingBottom: "calc(28px + var(--safe-bottom))" }}>
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-[0.32em] text-white/70">Private club</span>
          <span className="text-[10px] font-semibold uppercase tracking-[0.32em] text-white/70">Est. 2026</span>
        </div>

        <div className="flex flex-1 flex-col pt-[calc(min(100vw,560px)*0.75-70px)]">
          <div className="my-auto flex flex-col">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo.webp" alt="Stay in Motion logo" width={96} height={64} className="-ml-1.5 h-16 w-24 mix-blend-lighten" />
          <h1 className="login-title mt-3 text-[64px] leading-[0.84]">STAY IN<br />MOTION</h1>
          <div className="mt-4 flex items-center gap-3">
            <span className="h-px w-8 bg-white/30" aria-hidden="true" />
            <span className="num text-[13px] font-semibold uppercase tracking-[0.2em] whitespace-nowrap text-white/70">Four runners · One mission</span>
          </div>
          </div>
          <div className="flex flex-col gap-3 pt-8">
            {error && <p role="alert" className="rounded-[10px] bg-white/5 px-3 py-2 text-[13px] text-red-200">Sign-in didn&apos;t complete. Try again.</p>}
            {button}
            <p className="text-center text-[12px] text-white/45">Only the four of us can see what&apos;s inside.</p>
          </div>
        </div>
      </div>
    </main>
  );
}
