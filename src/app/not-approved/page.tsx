import { SignOutButton } from "./SignOutButton";

export const dynamic = "force-dynamic";

export default function NotApproved() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center gap-5 px-6">
      <div className="num text-[32px] font-bold tracking-[0.06em]">STAY IN MOTION</div>
      <p className="text-[15px] text-sub">This Google account isn&apos;t on the club roster, so there&apos;s nothing to show here.</p>
      <p className="text-[13px] text-muted">If you&apos;re one of the four, sign out and choose the Google account Jake added. Otherwise, ask Jake.</p>
      <SignOutButton />
    </main>
  );
}
