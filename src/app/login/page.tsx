import { redirect } from "next/navigation";
import { DEMO_MODE, SUPABASE_CONFIGURED } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";
import { SetupNeeded } from "@/components/SetupNeeded";
import { LoginHero } from "@/components/LoginHero";
import { GoogleButton } from "./GoogleButton";

export const dynamic = "force-dynamic";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (DEMO_MODE) redirect("/");
  if (!SUPABASE_CONFIGURED) return <SetupNeeded />;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/");
  const { error } = await searchParams;
  return <LoginHero error={!!error} button={<GoogleButton />} />;
}
