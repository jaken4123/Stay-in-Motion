import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  if (code) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const { data: memberId } = await supabase.rpc("claim_membership");
      return NextResponse.redirect(`${origin}${memberId ? "/" : "/not-approved"}`);
    }
  }
  return NextResponse.redirect(`${origin}/login?error=auth`);
}
