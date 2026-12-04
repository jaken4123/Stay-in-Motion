import { redirect } from "next/navigation";
import { DemoApp, LiveApp } from "@/components/AppShells";
import { DEMO_MODE, SUPABASE_CONFIGURED } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";
import { SetupNeeded } from "@/components/SetupNeeded";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (DEMO_MODE) return <DemoApp scenario="midweek" />;
  if (!SUPABASE_CONFIGURED) return <SetupNeeded />;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberId } = await supabase.rpc("claim_membership");
  if (!memberId) redirect("/not-approved");
  return <LiveApp />;
}
